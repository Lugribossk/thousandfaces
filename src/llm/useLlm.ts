import {createContext, useCallback, useContext, useSyncExternalStore} from "react";

import type {Llm} from "./Llm.ts";

const LlmContext = createContext<Llm | null>(null);

export const LlmProvider = LlmContext.Provider;

/** Returns the shared Llm. The component re-renders whenever a generation starts or ends. */
export const useLlm = (): Llm => {
    const llm = useContext(LlmContext);
    if (!llm) {
        throw new Error("useLlm() requires an LlmProvider");
    }

    const subscribe = useCallback((listener: () => void) => llm.subscribe(listener), [llm]);
    useSyncExternalStore(subscribe, () => llm.generation);

    return llm;
};
