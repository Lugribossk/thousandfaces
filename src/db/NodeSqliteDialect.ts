import type {DatabaseSync, SQLInputValue} from "node:sqlite";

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

import {getLogger} from "../logging.ts";

import type {DB} from "./schema.ts";

const sqlLog = getLogger("sql");

export class CamelCasePluginSync extends CamelCasePlugin {
    transformRowsSync(rows: unknown[]): any[] {
        return rows.map(row => this.mapRow(row as any));
    }
}

export const executeCompiledQuery = (sqlite: DatabaseSync, compiledQuery: CompiledQuery) => {
    const stmt = sqlite.prepare(compiledQuery.sql);
    const parameters = compiledQuery.parameters as SQLInputValue[];

    sqlLog.debug("{sql} {parameters}", {sql: compiledQuery.sql, parameters});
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

export class NodeSqliteDialect implements Dialect {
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

export class TransactionScope implements Disposable {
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
