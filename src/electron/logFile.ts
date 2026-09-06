import fs from "node:fs";
import path from "node:path";

const maxSizeBytes = 5 * 1024 * 1024;

export type LogFile = {
    write: (line: string) => void;
};

/**
 * Opens the file for appending, creating its folder, and keeps one previous file when it has grown past the size limit.
 * Throws when the folder cannot be written to, which is how main finds out the data folder is not usable.
 */
export const openLogFile = (file: string): LogFile => {
    fs.mkdirSync(path.dirname(file), {recursive: true});
    if (fs.existsSync(file) && fs.statSync(file).size > maxSizeBytes) {
        fs.renameSync(file, `${file}.1`);
    }
    const fd = fs.openSync(file, "a");
    return {
        write: line => {
            try {
                fs.writeSync(fd, `${line}\n`);
            } catch {
                // A full disk should not take the app down over a log line.
            }
        }
    };
};
