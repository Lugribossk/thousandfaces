import {createContext, useContext, useMemo, useSyncExternalStore} from "react";

import type {Database} from "./Database.ts";
import type {DB} from "./schema.ts";

const DatabaseContext = createContext<Database | null>(null);

export const DatabaseProvider = DatabaseContext.Provider;

/**
 * Returns the database, typed so that only the given tables can be queried.
 *
 * The component re-renders whenever a mutation is run (through any Database.run())
 * against one of the given tables, so its queries re-execute against fresh data.
 *
 * Without tables, the whole database is typed and nothing is subscribed to, for components that only write.
 */
export const useDb = <T extends keyof DB>(...tables: T[]): Database<Pick<DB, T>> => {
    const db = useContext(DatabaseContext);
    if (!db) {
        throw new Error("useDb() requires a DbContext.Provider");
    }

    // tables is typically an inline array literal, so key on its contents rather than its identity.
    const tablesKey = tables.join(" ");
    const subscribe = useMemo(() => {
        const subscribedTables = tablesKey === "" ? [] : (tablesKey.split(" ") as T[]);
        return (listener: () => void) => db.tableChanges.subscribe(subscribedTables, listener);
    }, [db, tablesKey]);
    useSyncExternalStore(subscribe, () => db.tableChanges.version(tables));

    return db as any;
};
