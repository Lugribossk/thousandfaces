import type {SqliteHandle} from "../db/SqliteHandle.ts";

/**
 * Both sides of the database that is exposed from the preload (which has Node and the open file) to the renderer (which can do
 * neither). Errors are turned into values on the way over (since an exception thrown in the preload does not carry its
 * message across the context bridge), and thrown again on the other side.
 */

type Result<T> = {ok: true; value: T} | {ok: false; message: string};

/** The handle as exposed on window.sqlite, the same methods with errors returned rather than thrown. */
type SqliteApi = {
    [K in keyof SqliteHandle]: (...args: Parameters<SqliteHandle[K]>) => Result<ReturnType<SqliteHandle[K]>>;
};

/** What window.sqlite is: the handle, or why the preload could not open the file. */
export type SqliteBridge = SqliteApi | {openError: string};

/** The preload could not open the database file, e.g. since it is damaged or another program has it locked. */
export class DatabaseOpenError extends Error {}

const wrap =
    <A extends unknown[], R>(fn: (...args: A) => R) =>
    (...args: A): Result<R> => {
        try {
            return {ok: true, value: fn(...args)};
        } catch (error) {
            return {ok: false, message: error instanceof Error ? error.message : String(error)};
        }
    };

/** The preload's side, for exposing the handle it opened. */
export const wrapSqlite = (handle: SqliteHandle): SqliteApi => ({
    execute: wrap(handle.execute),
    exec: wrap(handle.exec),
    isTransaction: wrap(handle.isTransaction),
    close: wrap(handle.close)
});

const unwrap = <T>(result: Result<T>): T => {
    if (!result.ok) {
        throw new Error(result.message);
    }
    return result.value;
};

/** The renderer's side, a handle over the database the preload opened. Each call is one crossing of the bridge. */
export const unwrapSqlite = (bridge: SqliteBridge): SqliteHandle => {
    if ("openError" in bridge) {
        throw new DatabaseOpenError(bridge.openError);
    }
    return {
        execute: (sql, parameters) => unwrap(bridge.execute(sql, parameters)),
        exec: sql => unwrap(bridge.exec(sql)),
        isTransaction: () => unwrap(bridge.isTransaction()),
        close: () => unwrap(bridge.close())
    };
};
