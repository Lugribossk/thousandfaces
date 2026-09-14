import {
    type CompiledQuery,
    DeleteQueryBuilder,
    DeleteResult,
    type FunctionModule,
    InsertQueryBuilder,
    InsertResult,
    Kysely,
    type SelectQueryBuilder,
    type Simplify,
    UpdateQueryBuilder,
    UpdateResult
} from "kysely";
import {Migrator} from "kysely/migration";

import {getLogger} from "../app/logging.ts";
import {migrations} from "../migrations/migrations.ts";

import {
    CamelCasePluginSync,
    executeCompiledQuery,
    NodeSqliteDialect,
    TableChangeEmitter,
    TransactionScope
} from "./NodeSqliteDialect.ts";
import type {SqliteHandle} from "./SqliteHandle.ts";
import {jsonResultKeys, parseJsonColumns} from "./jsonColumns.ts";
import {mutatedTables} from "./queryNodes.ts";
import {measureQuery, measureTableChange} from "./queryProfile.ts";
import type {DB} from "./schema.ts";

const log = getLogger("db");

export class Database<Schema = DB> {
    private readonly kysely: Kysely<Schema>;
    private readonly camel: CamelCasePluginSync;
    readonly sqlite: SqliteHandle;
    readonly tableChanges: TableChangeEmitter;

    constructor(
        kysely: Kysely<Schema>,
        sqlite: SqliteHandle,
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
        // toOperationNode() has the plugins applied, so the names are snake_case while subscribers use the schema's camelCase.
        this.notifyChanged(mutatedTables(query.toOperationNode()).map(table => this.camel.toCamelCase(table)));
        return result;
    }

    /** Tells the subscribers which tables the mutation changed, which is what triggers the re-render. */
    protected notifyChanged(tables: string[]) {
        this.tableChanges.notify(tables);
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
            return new UpdateResult(result.numAffectedRows, undefined) as any;
        }
        if (query instanceof DeleteQueryBuilder) {
            const compiledQuery = query.compile();
            const result = this.executeQuery(compiledQuery);
            if ("returning" in compiledQuery.query && compiledQuery.query.returning) {
                return result.rows[0];
            }
            return new DeleteResult(result.numAffectedRows) as any;
        }
        throw new Error("Unknown query type");
    }

    close() {
        this.sqlite.close();
    }

    /** The same database, reporting every query it runs to the devtools performance view. */
    withProfiling(): Database<Schema> {
        return new ProfiledDatabase(this.kysely, this.sqlite, this.camel, this.tableChanges);
    }
}

/** Takes a handle rather than a filename so the file can be open in another process, see openSqlite and SqliteHandle. */
export const createDatabase = (sqlite: SqliteHandle): Database => {
    const camel = new CamelCasePluginSync();
    const kysely = new Kysely<DB>({
        dialect: new NodeSqliteDialect(sqlite),
        plugins: [camel],
        log: event => {
            if (event.level === "error") {
                log.error("Query failed: {sql} {error}", {sql: event.query.sql, error: event.error});
                // The parameters are user data, so they only go out at debug level, which production has off.
                log.debug("Failed query parameters: {parameters}", {parameters: event.query.parameters});
            }
        }
    });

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

class ProfiledDatabase<Schema = DB> extends Database<Schema> {
    protected override executeQuery(compiledQuery: CompiledQuery) {
        const start = performance.now();
        const result = super.executeQuery(compiledQuery);
        measureQuery(compiledQuery, start, performance.now(), result);
        return result;
    }

    protected override notifyChanged(tables: string[]) {
        const start = performance.now();
        super.notifyChanged(tables);
        measureTableChange(tables, start, performance.now());
    }
}
