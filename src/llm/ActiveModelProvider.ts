import {createContext, use, useCallback, useContext, useSyncExternalStore} from "react";

import type {ActiveModel, ActiveModelStore} from "./ActiveModelStore.ts";

const ActiveModelContext = createContext<ActiveModelStore | null>(null);

export const ActiveModelProvider = ActiveModelContext.Provider;

/** Returns the shared store, for retrying and testing connections. The component re-renders when the model is forgotten. */
export const useActiveModelStore = (): ActiveModelStore => {
    const store = useContext(ActiveModelContext);
    if (!store) {
        throw new Error("useActiveModelStore() requires an ActiveModelProvider");
    }

    const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store]);
    useSyncExternalStore(subscribe, () => store.version);

    return store;
};

/** The active connection's model, suspending until it is known. */
export const useActiveModel = (): ActiveModel => use(useActiveModelStore().promise());
