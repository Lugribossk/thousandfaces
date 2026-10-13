import type {SQLInputValue} from "node:sqlite";

import {
    CamelCasePlugin,
    CompiledQuery,
    type DatabaseConnection,
    type Dialect,
    type Driver,
    type Kysely,
    type QueryResult,
    SqliteAdapter,
    SqliteIntrospector,
    SqliteQueryCompiler
} from "kysely";

import {getLogger} from "../app/logging.ts";

import type {SqliteHandle} from "./SqliteHandle.ts";
import type {DB} from "./schema.ts";

const sqlLog = getLogger("sql");

export class CamelCasePluginSync extends CamelCasePlugin {
    transformRowsSync(rows: unknown[]): any[] {
        return rows.map(row => this.mapRow(row as any));
    }

    toCamelCase(identifier: string): string {
        return this.camelCase(identifier);
    }
}

export const executeCompiledQuery = (sqlite: SqliteHandle, compiledQuery: CompiledQuery) => {
    const parameters = compiledQuery.parameters as SQLInputValue[];
    sqlLog.trace("{sql} {parameters}", {sql: compiledQuery.sql, parameters});
    const {rows, changes, lastInsertRowid} = sqlite.execute(compiledQuery.sql, parameters);
    return {
        rows,
        numAffectedRows: BigInt(changes),
        insertId: BigInt(lastInsertRowid)
    };
};

class NodeSqliteConnection implements DatabaseConnection {
    private readonly sqlite: SqliteHandle;

    constructor(sqlite: SqliteHandle) {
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

    constructor(sqlite: SqliteHandle) {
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

/**
 * SQLite does roll back schema changes, while Kysely's adapter says it does not. The migrator only runs in a transaction
 * it is handed when the adapter says so, see migrateDatabase.
 */
class TransactionalSqliteAdapter extends SqliteAdapter {
    override get supportsTransactionalDdl(): boolean {
        return true;
    }
}

export class NodeSqliteDialect implements Dialect {
    private readonly sqlite: SqliteHandle;

    constructor(sqlite: SqliteHandle) {
        this.sqlite = sqlite;
    }

    createAdapter() {
        return new TransactionalSqliteAdapter();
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

export class TransactionScope implements Disposable {
    private static counter = 0;

    private readonly sqlite: SqliteHandle;
    // The savepoint name for a nested scope, or undefined for a top-level BEGIN.
    private readonly savepoint: string | undefined;
    private done = false;

    constructor(sqlite: SqliteHandle) {
        this.sqlite = sqlite;
        if (sqlite.isTransaction()) {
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
        this.sqlite.exec(this.savepoint ? `RELEASE ${this.savepoint}` : "COMMIT");
        this.done = true;
    }

    [Symbol.dispose](): void {
        if (this.done) {
            return;
        }
        this.done = true;
        if (!this.savepoint) {
            // A failed COMMIT may have already ended the transaction; only roll
            // back if one is still active, so we don't throw a secondary error
            // that would mask the original via SuppressedError.
            if (this.sqlite.isTransaction()) {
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
