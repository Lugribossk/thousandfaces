import fs from "node:fs";
import path from "node:path";
import {performance} from "node:perf_hooks";
import {DatabaseSync, type SQLInputValue} from "node:sqlite";
import url from "node:url";

import {
    AliasNode,
    CamelCasePlugin,
    CompiledQuery,
    type DatabaseConnection,
    DeleteQueryBuilder,
    DeleteQueryNode,
    DeleteResult,
    type Dialect,
    type Driver,
    type FunctionModule,
    InsertQueryBuilder,
    InsertQueryNode,
    InsertResult,
    Kysely,
    type OperationNode,
    type QueryResult,
    type SelectQueryBuilder,
    type Simplify,
    SqliteAdapter,
    SqliteIntrospector,
    SqliteQueryCompiler,
    TableNode,
    UpdateQueryBuilder,
    UpdateQueryNode,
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

class TransactionScope implements Disposable {
    private static counter = 0;

    private readonly sqlite: DatabaseSync;
    // The savepoint name for a nested scope, or undefined for a top-level BEGIN.
    private readonly savepoint: string | undefined;
    private done = false;

    constructor(sqlite: DatabaseSync) {
        this.sqlite = sqlite;
        if (sqlite.isTransaction) {
            this.savepoint = `sp_${TransactionScope.counter++}`;
            sqlite.exec(`SAVEPOINT ${this.savepoint}`);
        } else {
            this.savepoint = undefined;
            sqlite.exec("BEGIN");
        }
    }

    commit(): void {
        if (this.done) {
            return;
        }
        // Set only after the statement succeeds: if COMMIT throws, the scope is
        // still considered open so dispose() can roll back.
        this.sqlite.exec(this.savepoint === undefined ? "COMMIT" : `RELEASE ${this.savepoint}`);
        this.done = true;
    }

    [Symbol.dispose](): void {
        if (this.done) {
            return;
        }
        this.done = true;
        if (this.savepoint === undefined) {
            // A failed COMMIT may have already ended the transaction; only roll
            // back if one is still active, so we don't throw a secondary error
            // that would mask the original via SuppressedError.
            if (this.sqlite.isTransaction) {
                this.sqlite.exec("ROLLBACK");
            }
        } else {
            // ROLLBACK TO reverts the work but leaves the savepoint on the stack,
            // so release it as well to fully unwind this scope.
            this.sqlite.exec(`ROLLBACK TO ${this.savepoint}`);
            this.sqlite.exec(`RELEASE ${this.savepoint}`);
        }
    }
}

const nodeTableName = (node: OperationNode | undefined): string | undefined => {
    if (!node) {
        return undefined;
    }
    if (TableNode.is(node)) {
        return node.table.identifier.name;
    }
    if (AliasNode.is(node)) {
        return nodeTableName(node.node);
    }
    return undefined;
};

/**
 * The tables written to by an insert/update/delete query.
 *
 * Only sees the tables named in the query itself: tables mutated indirectly via ON DELETE/UPDATE
 * CASCADE foreign keys or triggers are not included, so their subscribers will not be notified.
 * If the schema gains such constraints, either extend this with a map of dependent tables
 * or call tableChanges.notify() manually after the mutation.
 */
const mutatedTables = (node: OperationNode): string[] => {
    const tables: (string | undefined)[] = [];
    if (InsertQueryNode.is(node)) {
        tables.push(nodeTableName(node.into));
    } else if (UpdateQueryNode.is(node)) {
        tables.push(nodeTableName(node.table));
    } else if (DeleteQueryNode.is(node)) {
        tables.push(...node.from.froms.map(nodeTableName));
    }
    return tables.filter(t => t !== undefined);
};

export class TableChangeEmitter {
    private readonly listeners = new Map<string, Set<() => void>>();
    private readonly versions = new Map<string, number>();

    subscribe(tables: readonly (keyof DB)[], listener: () => void): () => void {
        for (const table of tables) {
            let set = this.listeners.get(table);
            if (!set) {
                set = new Set();
                this.listeners.set(table, set);
            }
            set.add(listener);
        }
        return () => {
            for (const table of tables) {
                this.listeners.get(table)?.delete(listener);
            }
        };
    }

    /** Monotonically increasing counter covering the given tables, usable as a useSyncExternalStore snapshot. */
    version(tables: readonly (keyof DB)[]): number {
        let sum = 0;
        for (const table of tables) {
            sum += this.versions.get(table) ?? 0;
        }
        return sum;
    }

    notify(tables: readonly string[]) {
        // Deduplicate so a listener subscribed to multiple affected tables only fires once.
        const toCall = new Set<() => void>();
        for (const table of tables) {
            this.versions.set(table, (this.versions.get(table) ?? 0) + 1);
            this.listeners.get(table)?.forEach(listener => toCall.add(listener));
        }
        toCall.forEach(listener => listener());
    }
}

export class DatabaseWrapper<Schema = DB> {
    private readonly kysely: Kysely<Schema>;
    private readonly camel: CamelCasePluginSync;
    readonly sqlite: DatabaseSync;
    readonly tableChanges: TableChangeEmitter;

    constructor(
        kysely: Kysely<Schema>,
        sqlite: DatabaseSync,
        camel: CamelCasePluginSync,
        tableChanges = new TableChangeEmitter()
    ) {
        this.kysely = kysely;
        this.camel = camel;
        this.sqlite = sqlite;
        this.tableChanges = tableChanges;
    }

    get query(): Kysely<Schema> {
        return this.kysely;
    }

    get fn(): FunctionModule<Schema, keyof Schema> {
        return this.kysely.fn;
    }

    tx<F extends (...params: any[]) => unknown>(fn: F): (...params: Parameters<F>) => ReturnType<F> {
        // node:sqlite has no transaction() helper like better-sqlite3/bun:sqlite.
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

    /**
     * A scoped transaction for use with `using`. Begins immediately and, on scope exit, rolls back unless `commit()` was called first:
     * ```ts
     * using tx = db.transaction();
     * db.run(...);
     * tx.commit();
     * ```
     * Nested scopes use savepoints, so an inner rollback does not discard the outer transaction.
     */
    transaction(): TransactionScope {
        return new TransactionScope(this.sqlite);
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
        const result = this.runQuery(query);
        this.tableChanges.notify(mutatedTables(query.toOperationNode()));
        return result;
    }

    private runQuery<A, B extends keyof A, C, D extends keyof A>(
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

    close() {
        this.sqlite.close();
    }

    withTimings() {
        return new TimingDatabaseWrapper(this.kysely, this.sqlite, this.camel, this.tableChanges);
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

export class TimingDatabaseWrapper<Schema = DB> extends DatabaseWrapper<Schema> {
    private timeSpent: number;

    constructor(
        kysely: Kysely<Schema>,
        sqlite: DatabaseSync,
        camel: CamelCasePluginSync,
        tableChanges?: TableChangeEmitter
    ) {
        super(kysely, sqlite, camel, tableChanges);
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
