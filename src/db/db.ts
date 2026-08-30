import fs from "node:fs";
import path from "node:path";
import {performance} from "node:perf_hooks";
import {DatabaseSync, type SQLInputValue} from "node:sqlite";
import url from "node:url";

import {
    CamelCasePlugin,
    CompiledQuery,
    type DatabaseConnection,
    DeleteQueryBuilder,
    DeleteResult,
    type Dialect,
    type Driver,
    type FunctionModule,
    InsertQueryBuilder,
    InsertResult,
    Kysely,
    type QueryResult,
    type SelectQueryBuilder,
    type Simplify,
    SqliteAdapter,
    SqliteIntrospector,
    SqliteQueryCompiler,
    UpdateQueryBuilder,
    UpdateResult
} from "kysely";
import {FileMigrationProvider, Migrator} from "kysely/migration";

import type {DB} from "./schema.ts";

export class CamelCasePluginSync extends CamelCasePlugin {
    transformRowsSync(rows: unknown[]): any[] {
        return rows.map(row => this.mapRow(row as any));
    }
}

const executeCompiledQuery = (sqlite: DatabaseSync, compiledQuery: CompiledQuery) => {
    const stmt = sqlite.prepare(compiledQuery.sql);
    const parameters = compiledQuery.parameters as SQLInputValue[];

    // console.log(compiledQuery.sql, compiledQuery.parameters)
    if (stmt.columns().length > 0) {
        return {
            rows: stmt.all(...parameters)
        };
    } else {
        const {changes, lastInsertRowid} = stmt.run(...parameters);
        return {
            numAffectedRows: BigInt(changes),
            insertId: BigInt(lastInsertRowid),
            rows: []
        };
    }
};

class NodeSqliteConnection implements DatabaseConnection {
    private readonly sqlite: DatabaseSync;

    constructor(sqlite: DatabaseSync) {
        this.sqlite = sqlite;
    }

    executeQuery<R>(compiledQuery: CompiledQuery): Promise<QueryResult<R>> {
        return Promise.resolve(executeCompiledQuery(this.sqlite, compiledQuery) as QueryResult<R>);
    }

    streamQuery(): AsyncIterableIterator<never> {
        throw new Error("Streaming is not supported");
    }
}

class NodeSqliteDriver implements Driver {
    private readonly connection: NodeSqliteConnection;

    constructor(sqlite: DatabaseSync) {
        this.connection = new NodeSqliteConnection(sqlite);
    }

    async init() {}

    async acquireConnection() {
        return this.connection;
    }

    async beginTransaction(connection: DatabaseConnection) {
        await connection.executeQuery(CompiledQuery.raw("begin"));
    }

    async commitTransaction(connection: DatabaseConnection) {
        await connection.executeQuery(CompiledQuery.raw("commit"));
    }

    async rollbackTransaction(connection: DatabaseConnection) {
        await connection.executeQuery(CompiledQuery.raw("rollback"));
    }

    async releaseConnection() {}

    async destroy() {}
}

class NodeSqliteDialect implements Dialect {
    private readonly sqlite: DatabaseSync;

    constructor(sqlite: DatabaseSync) {
        this.sqlite = sqlite;
    }

    createAdapter() {
        return new SqliteAdapter();
    }

    createDriver() {
        return new NodeSqliteDriver(this.sqlite);
    }

    createIntrospector(db: Kysely<any>) {
        return new SqliteIntrospector(db);
    }

    createQueryCompiler() {
        return new SqliteQueryCompiler();
    }
}

export class DatabaseWrapper {
    private readonly kysely: Kysely<DB>;
    private readonly camel: CamelCasePluginSync;
    readonly sqlite: DatabaseSync;

    constructor(kysely: Kysely<DB>, sqlite: DatabaseSync, camel: CamelCasePluginSync) {
        this.kysely = kysely;
        this.camel = camel;
        this.sqlite = sqlite;
    }

    get query(): Kysely<DB> {
        return this.kysely;
    }

    get fn(): FunctionModule<DB, keyof DB> {
        return this.kysely.fn;
    }

    tx<F extends (...params: any[]) => unknown>(fn: F): (...params: Parameters<F>) => ReturnType<F> {
        // node:sqlite has no transaction() helper like better-sqlite3/bun:sqlite.
        // TODO Nested transactions via savepoints.
        return (...params: Parameters<F>): ReturnType<F> => {
            this.sqlite.exec("BEGIN");
            try {
                const result = fn(...params) as ReturnType<F>;
                this.sqlite.exec("COMMIT");
                return result;
            } catch (e) {
                this.sqlite.exec("ROLLBACK");
                throw e;
            }
        };
    }

    protected executeQuery(compiledQuery: CompiledQuery) {
        const result = executeCompiledQuery(this.sqlite, compiledQuery);
        return {
            ...result,
            rows: this.camel.transformRowsSync(result.rows)
        };
    }

    findAll<A, B extends keyof A, C>(query: SelectQueryBuilder<A, B, C>): Simplify<C>[] {
        const compiledQuery = query.compile();
        const result = this.executeQuery(compiledQuery);
        return result.rows;
    }

    findOne<A, B extends keyof A, C>(query: SelectQueryBuilder<A, B, C>): Simplify<C> | undefined {
        const compiledQuery = query.compile();
        const result = this.executeQuery(compiledQuery);
        return result.rows[0];
    }

    findUnique<A, B extends keyof A, C>(query: SelectQueryBuilder<A, B, C>): Simplify<C> {
        const compiledQuery = query.compile();
        const result = this.executeQuery(compiledQuery);
        if (result.rows.length === 0) {
            throw new Error("Not found");
        }
        if (result.rows.length > 1) {
            throw new Error("Result was not unique");
        }
        return result.rows[0];
    }

    run<A, B extends keyof A, C, D extends keyof A>(
        query: InsertQueryBuilder<A, B, C> | DeleteQueryBuilder<A, B, C> | UpdateQueryBuilder<A, B, D, C>
    ): Simplify<C> {
        if (query instanceof InsertQueryBuilder) {
            const compiledQuery = query.compile();
            const result = this.executeQuery(compiledQuery);
            if ("returning" in compiledQuery.query && compiledQuery.query.returning) {
                return result.rows[0];
            }
            return new InsertResult(result.insertId, result.numAffectedRows) as any;
        }
        if (query instanceof UpdateQueryBuilder) {
            const compiledQuery = query.compile();
            const result = this.executeQuery(compiledQuery);
            if ("returning" in compiledQuery.query && compiledQuery.query.returning) {
                return result.rows[0];
            }
            return new UpdateResult(result.numAffectedRows ?? BigInt(0), undefined) as any;
        }
        if (query instanceof DeleteQueryBuilder) {
            const compiledQuery = query.compile();
            const result = this.executeQuery(compiledQuery);
            if ("returning" in compiledQuery.query && compiledQuery.query.returning) {
                return result.rows[0];
            }
            return new DeleteResult(result.numAffectedRows ?? BigInt(0)) as any;
        }
        throw new Error("Unknown query type");
    }

    withTimings() {
        return new TimingDatabaseWrapper(this.kysely, this.sqlite, this.camel);
    }
}

export const createDb = (filename: string): DatabaseWrapper => {
    if (filename !== ":memory:") {
        fs.mkdirSync(path.dirname(filename), {recursive: true});
    }
    const sqlite = new DatabaseSync(filename);
    const camel = new CamelCasePluginSync();
    const kysely = new Kysely<DB>({
        dialect: new NodeSqliteDialect(sqlite),
        plugins: [camel],
        log: ["error"]
    });

    // https://sqlite.org/pragma.html
    sqlite.exec("PRAGMA synchronous = NORMAL");
    sqlite.exec("PRAGMA busy_timeout = 5000");
    sqlite.exec("PRAGMA foreign_keys = ON");
    sqlite.exec("PRAGMA secure_delete = FAST");
    sqlite.exec("PRAGMA journal_size_limit = 67108864");
    sqlite.exec("PRAGMA cache_size = -20000");
    sqlite.exec("PRAGMA temp_store = MEMORY");
    sqlite.exec("PRAGMA mmap_size = 1000000000");

    sqlite.function("uuid4", () => crypto.randomUUID());

    return new DatabaseWrapper(kysely, sqlite, camel);
};

export const migrateDb = async (kysely: Kysely<DB>) => {
    const migrator = new Migrator({
        db: kysely,
        provider: new FileMigrationProvider({
            fs: fs.promises,
            path: {
                // Has to be converted to a file:// url on Windows.
                join: (...names) => url.pathToFileURL(path.join(...names)).toString()
            },
            migrationFolder: path.join(import.meta.dirname, "../migrations")
        })
    });

    const result = await migrator.migrateToLatest();

    if (result.error) {
        throw result.error instanceof Error ? result.error : new Error(result.error as string);
    }

    if (!result.results) {
        throw new Error();
    } else if (result.results.length === 0) {
        console.log("No database migrations to apply.");
    } else {
        console.log(`Database migrations applied: ${result.results.map(r => r.migrationName).join(", ")}`);
    }
};

export class TimingDatabaseWrapper extends DatabaseWrapper {
    private timeSpent: number;

    constructor(kysely: Kysely<DB>, sqlite: DatabaseSync, camel: CamelCasePluginSync) {
        super(kysely, sqlite, camel);
        this.timeSpent = 0;
    }

    getTimeSpent() {
        return this.timeSpent;
    }

    protected override executeQuery(compiledQuery: CompiledQuery): {rows: any[]} {
        const start = performance.now();
        const result = super.executeQuery(compiledQuery);
        this.timeSpent += performance.now() - start;
        return result;
    }
}
