import fs from "node:fs";
import path from "node:path";
import {format} from "node:util";

// Logtape only runs in the renderer, where its sink is the console, see logging.ts. Electron sends everything the renderer
// prints to main as "console-message" events, and main.ts passes those to writeLine. So main sets the time, level and
// process for every line, both its own and the renderer's, and the renderer's formatter leaves those out.
// The levels are filtered in the renderer's logtape config. Main writes whatever arrives, so anything else the renderer
// prints, like an uncaught exception, ends up in the file too.

const maxSizeBytes = 5 * 1024 * 1024;

/** The same levels as Electron's console-message event. */
export type LogLevel = "debug" | "info" | "warning" | "error";

export type Logging = {
    /** Writes a line as `time LEVEL [process] message`, where the renderer's messages start with their logtape category. */
    writeLine: (level: LogLevel, process: "main" | "renderer", message: string) => void;
    /** Main's own messages, under a category alongside the renderer's app.* ones. */
    log: (level: LogLevel, ...parts: unknown[]) => void;
};

/**
 * Opens the file for appending, creating its folder, and keeps one previous file when it has grown past the size limit.
 * Throws when the folder cannot be written to, which is how main finds out the data folder is not usable.
 */
export const openLogging = (file: string): Logging => {
    fs.mkdirSync(path.dirname(file), {recursive: true});
    if (fs.existsSync(file) && fs.statSync(file).size > maxSizeBytes) {
        fs.renameSync(file, `${file}.1`);
    }
    const fd = fs.openSync(file, "a");

    const writeLine: Logging["writeLine"] = (level, process, message) => {
        const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(7)} [${process}] ${message}`;
        if (level === "error" || level === "warning") {
            console.error(line);
        } else {
            console.log(line);
        }
        try {
            fs.writeSync(fd, `${line}\n`);
        } catch {
            // A full disk should not take the app down over a log line.
        }
    };
    return {
        writeLine,
        log: (level, ...parts) => writeLine(level, "main", `app.main: ${format(...parts)}`)
    };
};
