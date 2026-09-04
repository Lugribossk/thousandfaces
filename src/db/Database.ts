import fs from "node:fs";
import path from "node:path";
import {performance} from "node:perf_hooks";
import {DatabaseSync} from "node:sqlite";

import {
    AliasNode,
    type CompiledQuery,
    DeleteQueryBuilder,
    DeleteQueryNode,
    DeleteResult,
    type FunctionModule,
    InsertQueryBuilder,
    InsertQueryNode,
    InsertResult,
    Kysely,
    type OperationNode,
    type SelectQueryBuilder,
    type Simplify,
    TableNode,
    UpdateQueryBuilder,
    UpdateQueryNode,
    UpdateResult
} from "kysely";
import {Migrator} from "kysely/migration";

import {getLogger} from "../logging.ts";
import {migrations} from "../migrations/migrations.ts";

import {
    CamelCasePluginSync,
    executeCompiledQuery,
    NodeSqliteDialect,
    TableChangeEmitter,
    TransactionScope
} from "./NodeSqliteDialect.ts";
import {jsonResultKeys, parseJsonColumns} from "./jsonColumns.ts";
import type {DB} from "./schema.ts";

const log = getLogger("db");

export class Database<Schema = DB> {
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
        return this.select(query);
    }

    findOne<A, B extends keyof A, C>(query: SelectQueryBuilder<A, B, C>): Simplify<C> | undefined {
        return this.select(query)[0];
    }

    findUnique<A, B extends keyof A, C>(query: SelectQueryBuilder<A, B, C>): Simplify<C> {
        const rows = this.select(query);
        if (rows.length === 0) {
            throw new Error("Not found");
        }
        if (rows.length > 1) {
            throw new Error("Result was not unique");
        }
        return rows[0]!;
    }

    /** Runs the select with the JSON columns among its selections parsed. */
    private select<A, B extends keyof A, C>(query: SelectQueryBuilder<A, B, C>): Simplify<C>[] {
        const result = this.executeQuery(query.compile());
        // The builder's own node tree still has the camelCase names the rows come back with.
        parseJsonColumns(result.rows, jsonResultKeys(query.toOperationNode()));
        return result.rows;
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
        return new TimingDatabase(this.kysely, this.sqlite, this.camel, this.tableChanges);
    }
}

export const createDatabase = (filename: string): Database => {
    if (filename !== ":memory:") {
        fs.mkdirSync(path.dirname(filename), {recursive: true});
    }
    const sqlite = new DatabaseSync(filename);
    const camel = new CamelCasePluginSync();
    const kysely = new Kysely<DB>({
        dialect: new NodeSqliteDialect(sqlite),
        plugins: [camel],
        log: event => {
            if (event.level === "error") {
                log.error("Query failed: {sql} {parameters} {error}", {
                    sql: event.query.sql,
                    parameters: event.query.parameters,
                    error: event.error
                });
            }
        }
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

    return new Database(kysely, sqlite, camel);
};

export const migrateDatabase = async (db: Database) => {
    const migrator = new Migrator({
        db: db.query,
        provider: {getMigrations: async () => migrations}
    });

    const result = await migrator.migrateToLatest();

    if (result.error) {
        throw result.error instanceof Error ? result.error : new Error(result.error as string);
    }

    if (!result.results) {
        throw new Error("Error running migrations");
    } else if (result.results.length === 0) {
        log.info("No database migrations to apply.");
    } else {
        log.info("Database migrations applied: {names}", {names: result.results.map(r => r.migrationName).join(", ")});
    }
};

export class TimingDatabase<Schema = DB> extends Database<Schema> {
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
 * Only sees the tables named in the query itself. Tables mutated indirectly via ON DELETE/UPDATE CASCADE foreign keys or
 * triggers are not included, so their subscribers will not be notified.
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
