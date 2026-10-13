import fs from "node:fs";
import path from "node:path";
import {constants, DatabaseSync, type SQLInputValue} from "node:sqlite";

type ExecuteResult = {
    rows: Record<string, unknown>[];
    /** Zero for statements that return rows. */
    changes: number | bigint;
    lastInsertRowid: number | bigint;
};

/**
 * What the database layer needs from sqlite. Everything takes and returns plain cloneable values so an implementation can
 * forward the calls across Electron's context bridge to the process that has the file open.
 */
export type SqliteHandle = {
    /** Runs one statement, with the rows for a select and the change counts for anything else. */
    execute: (sql: string, parameters: SQLInputValue[]) => ExecuteResult;
    /** Runs SQL without parameters or results, like BEGIN or a pragma. */
    exec: (sql: string) => void;
    isTransaction: () => boolean;
    close: () => void;
};

/** Opens the file in this process, creating its folder, with the pragmas and functions the app relies on. */
export const openSqlite = (filename: string): SqliteHandle => {
    if (filename !== ":memory:") {
        fs.mkdirSync(path.dirname(filename), {recursive: true});
    }
    const sqlite = new DatabaseSync(filename);
    // The renderer runs any SQL it likes, and ATTACH or VACUUM INTO would let it write a file anywhere. Backups are
    // made by main instead, see fileHandlers.ts.
    sqlite.setAuthorizer(action => (action === constants.SQLITE_ATTACH ? constants.SQLITE_DENY : constants.SQLITE_OK));

    // https://sqlite.org/pragma.html
    // First, so the other pragmas wait for another connection's lock rather than fail.
    sqlite.exec("PRAGMA busy_timeout = 5000");

    // SQLite saves these three in the database file and they need to be set before the first migration.
    // They are here rather than in the migrations because those run in a transaction, and the journal mode cannot be changed inside one.
    sqlite.exec("PRAGMA page_size = 8192");
    sqlite.exec("PRAGMA auto_vacuum = INCREMENTAL");
    sqlite.exec("PRAGMA journal_mode = WAL");

    sqlite.exec("PRAGMA synchronous = NORMAL");
    sqlite.exec("PRAGMA foreign_keys = ON");
    sqlite.exec("PRAGMA secure_delete = FAST");
    sqlite.exec("PRAGMA journal_size_limit = 67108864");
    sqlite.exec("PRAGMA cache_size = -20000");
    sqlite.exec("PRAGMA temp_store = MEMORY");
    sqlite.exec("PRAGMA mmap_size = 1000000000");
    sqlite.exec("PRAGMA optimize = 0x10002");

    sqlite.function("uuid4", () => crypto.randomUUID());

    // Prepared statements are kept by their SQL, as the app runs the same handful of query shapes over and over.
    const statements = new Map<string, ReturnType<DatabaseSync["prepare"]>>();
    const prepare = (sql: string) => {
        let statement = statements.get(sql);
        if (!statement) {
            statement = sqlite.prepare(sql);
            statements.set(sql, statement);
        }
        return statement;
    };

    return {
        execute: (sql, parameters) => {
            const statement = prepare(sql);
            if (statement.columns().length > 0) {
                return {
                    rows: statement.all(...parameters),
                    changes: 0,
                    lastInsertRowid: 0
                };
            }
            const {changes, lastInsertRowid} = statement.run(...parameters);
            return {rows: [], changes, lastInsertRowid};
        },
        exec: sql => sqlite.exec(sql),
        isTransaction: () => sqlite.isTransaction,
        close: () => {
            statements.clear();
            sqlite.close();
        }
    };
};
