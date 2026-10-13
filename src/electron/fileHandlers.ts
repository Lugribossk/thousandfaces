import fs from "node:fs";
import path from "node:path";
import {DatabaseSync} from "node:sqlite";

import {BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent, shell} from "electron";

import {
    FILE_CHANNELS,
    type OpenFileOptions,
    type PickedFile,
    type PickSavePathOptions,
    type SaveFileOptions
} from "./api.ts";

const pickFiles = async (event: IpcMainInvokeEvent, options: OpenFileOptions, many: boolean): Promise<PickedFile[]> => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, {
        title: options.title,
        filters: options.filters,
        properties: many ? ["openFile", "multiSelections"] : ["openFile"]
    });
    if (result.canceled) {
        return [];
    }
    return Promise.all(
        result.filePaths.map(async file => ({name: path.basename(file), data: await fs.promises.readFile(file)}))
    );
};

const pickSavePath = async (event: IpcMainInvokeEvent, options: PickSavePathOptions): Promise<string | undefined> => {
    const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender)!, {
        title: options.title,
        filters: options.filters,
        defaultPath: options.defaultName
    });
    return result.canceled || !result.filePath ? undefined : result.filePath;
};

/**
 * Writes a consistent copy of the database, including what is still in its WAL, through a connection of main's own.
 * The renderer's connection cannot do this, see SqliteHandle.ts. A file already at the target is replaced.
 */
const copyDatabase = (dbPath: string, target: string) => {
    // Also covers its -wal and -shm files. Lowercase since Windows paths ignore case.
    if (path.resolve(target).toLowerCase().startsWith(path.resolve(dbPath).toLowerCase())) {
        throw new Error("The backup cannot replace the file the app is using. Choose another name.");
    }
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.rmSync(target, {force: true});
    const db = new DatabaseSync(dbPath);
    try {
        // Waits for a write in the renderer to finish rather than failing.
        db.exec("PRAGMA busy_timeout = 5000");
        db.prepare("VACUUM INTO ?").run(target);
    } finally {
        db.close();
    }
};

/** How many of the copies made before updates to keep, as each can be as large as the database. */
const keptUpdateBackups = 3;

/** Copies the database into the backups folder next to it and removes the oldest copies beyond the ones kept. */
const backUpBeforeUpdate = (dbPath: string) => {
    const dir = path.join(path.dirname(dbPath), "backups");
    // A name that sorts by time and has no colons, which Windows does not allow, e.g. 2026-10-13-224105.
    const time = new Date().toISOString().slice(0, 19).replace("T", "-").replaceAll(":", "");
    copyDatabase(dbPath, path.join(dir, `before-update-${time}.sqlite`));
    const old = fs
        .readdirSync(dir)
        .filter(name => /^before-update-.*\.sqlite$/.test(name))
        .sort()
        .slice(0, -keptUpdateBackups);
    for (const name of old) {
        fs.rmSync(path.join(dir, name), {force: true});
    }
};

export const registerFileHandlers = (dataDir: string, dbPath: string) => {
    ipcMain.handle(FILE_CHANNELS.open, async (event, options: OpenFileOptions): Promise<PickedFile | undefined> => {
        const [file] = await pickFiles(event, options, false);
        return file;
    });
    ipcMain.handle(FILE_CHANNELS.openMany, (event, options: OpenFileOptions): Promise<PickedFile[]> =>
        pickFiles(event, options, true)
    );
    ipcMain.handle(FILE_CHANNELS.save, async (event, options: SaveFileOptions): Promise<boolean> => {
        const filePath = await pickSavePath(event, options);
        if (!filePath) {
            return false;
        }
        await fs.promises.writeFile(filePath, options.data);
        return true;
    });
    ipcMain.handle(FILE_CHANNELS.backUpDatabase, async (event, options: PickSavePathOptions): Promise<boolean> => {
        const filePath = await pickSavePath(event, options);
        if (!filePath) {
            return false;
        }
        copyDatabase(dbPath, filePath);
        return true;
    });
    ipcMain.handle(FILE_CHANNELS.backUpDatabaseBeforeUpdate, (): void => backUpBeforeUpdate(dbPath));
    ipcMain.handle(FILE_CHANNELS.openDataFolder, async (): Promise<void> => {
        // openPath resolves with a message when the file manager cannot be opened, and with "" on success.
        const failure = await shell.openPath(dataDir);
        if (failure) {
            throw new Error(failure);
        }
    });
};
