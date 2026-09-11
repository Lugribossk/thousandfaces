import fs from "node:fs";

import {type BrowserWindow, type Rectangle, screen} from "electron";
import {debounce} from "es-toolkit";

/** Where and how big the window was when it closed. The bounds are the unmaximized ones even when maximized. */
type WindowState = {
    bounds: Rectangle;
    maximized: boolean;
};

export const defaultWindowSize = {width: 1280, height: 1024};
/** How much of the saved window must still lie on some display for its position to be reused. */
const minVisiblePx = 100;
const saveDelayMs = 500;

const isWindowState = (value: unknown): value is WindowState => {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const {bounds, maximized} = value as {bounds?: unknown; maximized?: unknown};
    if (typeof maximized !== "boolean" || typeof bounds !== "object" || bounds === null) {
        return false;
    }
    const {x, y, width, height} = bounds as Partial<Rectangle>;
    return [x, y, width, height].every(n => typeof n === "number" && Number.isFinite(n));
};

/** Whether enough of the rectangle lies on some display's work area to grab and move it. */
const isReachable = (bounds: Rectangle): boolean =>
    screen.getAllDisplays().some(({workArea}) => {
        const overlapX =
            Math.min(bounds.x + bounds.width, workArea.x + workArea.width) - Math.max(bounds.x, workArea.x);
        const overlapY =
            Math.min(bounds.y + bounds.height, workArea.y + workArea.height) - Math.max(bounds.y, workArea.y);
        return overlapX >= minVisiblePx && overlapY >= minVisiblePx;
    });

/**
 * The saved state if the file has one and the window would still land on a display, e.g. a monitor that was unplugged
 * since drops the position. Anything unreadable falls back to the default size, centered by Electron.
 */
export const readWindowState = (file: string): {bounds: Partial<Rectangle>; maximized: boolean} => {
    let state: unknown;
    try {
        state = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
        return {bounds: defaultWindowSize, maximized: false};
    }
    if (!isWindowState(state)) {
        return {bounds: defaultWindowSize, maximized: false};
    }
    if (!isReachable(state.bounds)) {
        const {width, height} = state.bounds;
        return {bounds: {width, height}, maximized: state.maximized};
    }
    return state;
};

/** Writes the window's state to the file a moment after it changes and once more when it closes. */
export const trackWindowState = (win: BrowserWindow, file: string) => {
    const save = () => {
        const state: WindowState = {bounds: win.getNormalBounds(), maximized: win.isMaximized()};
        try {
            fs.writeFileSync(file, JSON.stringify(state));
        } catch {
            // Not worth failing over; the next start just opens at the default size.
        }
    };
    const saveLater = debounce(save, saveDelayMs);
    win.on("resize", saveLater);
    win.on("move", saveLater);
    win.on("maximize", saveLater);
    win.on("unmaximize", saveLater);
    win.on("close", () => {
        saveLater.cancel();
        save();
    });
};
