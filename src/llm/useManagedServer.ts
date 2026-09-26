import {createContext, useCallback, useContext, useSyncExternalStore} from "react";

import type {ManagedServer, ManagedServerStore} from "./ManagedServerStore.ts";

const ManagedServerContext = createContext<ManagedServerStore | null>(null);

export const ManagedServerProvider = ManagedServerContext.Provider;

/** Returns the shared store, for installing and starting the server. */
export const useManagedServerStore = (): ManagedServerStore => {
    const store = useContext(ManagedServerContext);
    if (!store) {
        throw new Error("useManagedServerStore() requires a ManagedServerProvider");
    }
    return store;
};

/** The state of the llama.cpp the app runs, re-rendering as it changes. */
export const useManagedServer = (): ManagedServer => {
    const store = useManagedServerStore();
    const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store]);
    return useSyncExternalStore(subscribe, () => store.snapshot);
};
