import {type EventPayload, handleGpuixEvent, useGpuixRequired} from "@gpuix/react";

// Works around gpuix's event registry not surviving bun --hot.
//
// The native window and its event callback are created once and survive hot reloads, but the
// callback dispatches into the event registry of the module instance it was created with.
// bun --hot re-evaluates the whole module graph on reload, so the remounted tree registers its
// handlers in a NEW registry instance and every input event is silently dropped in the old one.
//
// The render() onEvent option fires for every native event from that same surviving callback,
// so this module forwards events to the CURRENT registry through globalThis (which does survive
// reloads) - but only after a reload, since on a fresh start the built-in dispatch still works
// and forwarding would handle every event twice.

type HotGlobals = {
    __hotReloadEvals?: number;
    __hotReloadDispatch?: typeof handleGpuixEvent;
    __hotReloadRenderer?: Parameters<typeof handleGpuixEvent>[1];
};
const hotGlobals = globalThis as typeof globalThis & HotGlobals;

hotGlobals.__hotReloadEvals = (hotGlobals.__hotReloadEvals ?? 0) + 1;
hotGlobals.__hotReloadDispatch = hotGlobals.__hotReloadEvals > 1 ? handleGpuixEvent : undefined;

/** Pass as the onEvent option of render(). */
export const hotReloadOnEvent = (event: EventPayload) => {
    if (hotGlobals.__hotReloadRenderer) {
        hotGlobals.__hotReloadDispatch?.(event, hotGlobals.__hotReloadRenderer);
    }
};

/** Renders nothing. Mount anywhere in the app to capture the renderer that events belong to. */
export const HotReloadEventBridge = () => {
    hotGlobals.__hotReloadRenderer = useGpuixRequired();
    return null;
};
