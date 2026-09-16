import {useEffect, useMemo, useRef} from "react";

type RequestSignal = {
    /** Aborts the running request, if any, and returns the signal for the next one. */
    start: () => AbortSignal;
    abort: () => void;
};

/**
 * Gives a component's model calls an abort signal that fires when it unmounts, so closing a dialog stops the request
 * instead of leaving it to spend tokens on an answer nobody reads.
 */
export const useRequestSignal = (): RequestSignal => {
    const current = useRef<AbortController | undefined>(undefined);
    useEffect(() => () => current.current?.abort(), []);
    return useMemo(
        () => ({
            start: () => {
                current.current?.abort();
                current.current = new AbortController();
                return current.current.signal;
            },
            abort: () => current.current?.abort()
        }),
        []
    );
};
