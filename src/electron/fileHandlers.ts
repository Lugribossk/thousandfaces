import fs from "node:fs";
import path from "node:path";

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

export const registerFileHandlers = (dataDir: string) => {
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
    ipcMain.handle(
        FILE_CHANNELS.pickSavePath,
        async (event, options: PickSavePathOptions): Promise<string | undefined> => {
            const filePath = await pickSavePath(event, options);
            if (filePath) {
                await fs.promises.rm(filePath, {force: true});
            }
            return filePath;
        }
    );
    ipcMain.handle(FILE_CHANNELS.openDataFolder, async (): Promise<void> => {
        // openPath resolves with a message when the file manager cannot be opened, and with "" on success.
        const failure = await shell.openPath(dataDir);
        if (failure) {
            throw new Error(failure);
        }
    });
};
