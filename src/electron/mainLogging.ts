import fs from "node:fs";
import path from "node:path";
import {format} from "node:util";

import type {LogLevelSetting} from "./api.ts";

// Logtape only runs in the renderer, where its sink is the console, see logging.ts. Electron sends everything the renderer
// prints to main as "console-message" events, and main.ts passes those to writeLine. So main sets the time, level and
// process for every line, both its own and the renderer's, and the renderer's formatter leaves those out.
// The level setting is applied here, to every line that goes into the file, so that anything else the renderer prints,
// like an uncaught exception, and main's own lines follow it too. The terminal gets every line.

const maxSizeBytes = 5 * 1024 * 1024;

/** Lines kept while waiting for the level, so a renderer that never sends it cannot fill the memory. */
const maxPendingLines = 1000;

/** The same levels as Electron's console-message event. */
export type LogLevel = "debug" | "info" | "warning" | "error";

/** The line levels each setting writes to the file. Logtape's trace lines arrive as debug. */
const writtenLevels: Record<LogLevelSetting, LogLevel[]> = {
    off: [],
    error: ["error"],
    warning: ["warning", "error"],
    info: ["info", "warning", "error"],
    debug: ["debug", "info", "warning", "error"],
    trace: ["debug", "info", "warning", "error"]
};

export type Logging = {
    /** Writes a line as `time LEVEL [process] message`, where the renderer's messages start with their logtape category. */
    writeLine: (level: LogLevel, process: "main" | "renderer", message: string) => void;
    /** Main's own messages, under a category alongside the renderer's app.* ones. */
    log: (level: LogLevel, ...parts: unknown[]) => void;
    /** Applies the setting, which the renderer reads from the database, and writes the lines that waited for it. */
    setLevel: (setting: LogLevelSetting) => void;
    /** Writes the waiting lines at the default level, for when the renderer never sent the setting. */
    writePending: () => void;
};

/**
 * Matches the home folder as it appears in paths, file URLs and escaped strings, but not as the start of a longer
 * name like another user's folder. Undefined for a home like / that would match everywhere.
 */
const homePattern = (homeDir: string): RegExp | undefined => {
    if (homeDir.length < 4) {
        return undefined;
    }
    const forms = [...new Set([homeDir, homeDir.replaceAll("\\", "/"), homeDir.replaceAll("\\", "\\\\")])]
        .sort((a, b) => b.length - a.length)
        .map(form => form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    // Ignoring case since Windows paths do.
    return new RegExp(`(?:${forms.join("|")})(?![\\w.-])`, "gi");
};

/**
 * Opens the file for appending, creating its folder, and keeps one previous file when it has grown past the size limit.
 * Throws when the folder cannot be written to, which is how main finds out the data folder is not usable. The home
 * folder is written as ~, which keeps the user name out of the paths in error messages.
 */
export const openLogging = (file: string, homeDir: string): Logging => {
    fs.mkdirSync(path.dirname(file), {recursive: true});
    if (fs.existsSync(file) && fs.statSync(file).size > maxSizeBytes) {
        fs.renameSync(file, `${file}.1`);
    }
    const fd = fs.openSync(file, "a");
    const home = homePattern(homeDir);

    const append = (line: string) => {
        try {
            fs.writeSync(fd, `${home ? line.replace(home, "~") : line}\n`);
        } catch {
            // A full disk should not take the app down over a log line.
        }
    };

    // Main starts logging before the renderer has read the setting, so lines wait here until it is sent.
    let pending: {level: LogLevel; line: string}[] | undefined = [];
    let written: LogLevel[] = [];

    const writeLine: Logging["writeLine"] = (level, process, message) => {
        const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(7)} [${process}] ${message}`;
        if (level === "error" || level === "warning") {
            console.error(line);
        } else {
            console.log(line);
        }
        if (pending) {
            if (pending.length < maxPendingLines) {
                pending.push({level, line});
            }
        } else if (written.includes(level)) {
            append(line);
        }
    };

    const setLevel: Logging["setLevel"] = setting => {
        // The setting comes from the renderer, so anything unknown gets the default.
        written = Object.hasOwn(writtenLevels, setting) ? writtenLevels[setting] : writtenLevels.warning;
        for (const {level, line} of pending ?? []) {
            if (written.includes(level)) {
                append(line);
            }
        }
        pending = undefined;
    };

    return {
        writeLine,
        log: (level, ...parts) => writeLine(level, "main", `app.main: ${format(...parts)}`),
        setLevel,
        writePending: () => {
            if (pending) {
                setLevel("warning");
            }
        }
    };
};
