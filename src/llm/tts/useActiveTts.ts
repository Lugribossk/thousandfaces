import {createContext, useCallback, useContext, useSyncExternalStore} from "react";

import type {ActiveTtsStore} from "./ActiveTtsStore.ts";

const ActiveTtsContext = createContext<ActiveTtsStore | null>(null);

export const ActiveTtsProvider = ActiveTtsContext.Provider;

/**
 * Returns the shared store, for testing connections and transcribing clips. The component re-renders when the connection
 * is forgotten.
 */
export const useActiveTtsStore = (): ActiveTtsStore => {
    const store = useContext(ActiveTtsContext);
    if (!store) {
        throw new Error("useActiveTtsStore() requires an ActiveTtsProvider");
    }

    const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store]);
    useSyncExternalStore(subscribe, () => store.version);

    return store;
};
