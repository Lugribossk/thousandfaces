import {createContext, useCallback, useContext, useSyncExternalStore} from "react";

import type {Tts} from "./Tts.ts";

const TtsContext = createContext<Tts | null>(null);

export const TtsProvider = TtsContext.Provider;

/** Returns the shared Tts. The component re-renders whenever a reading starts, ends or fails. */
export const useTts = (): Tts => {
    const tts = useContext(TtsContext);
    if (!tts) {
        throw new Error("useTts() requires a TtsProvider");
    }

    const subscribe = useCallback((listener: () => void) => tts.subscribe(listener), [tts]);
    useSyncExternalStore(subscribe, () => tts.status);

    return tts;
};
