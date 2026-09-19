import {parseArgs} from "node:util";

import {contextBridge, ipcRenderer} from "electron";

import {openSqlite} from "../db/SqliteHandle.ts";

import {type FileApi, FILE_CHANNELS, type SecretApi, SECRET_CHANNELS, type WindowApi, WINDOW_CHANNELS} from "./api.ts";
import {wrapSqlite} from "./sqliteWrapper.ts";

// The preload has Node, so the database is opened here and the renderer reaches it through the context bridge without
// nodeIntegration. Main passes the path in among Chromium's own flags for the renderer process, see main.ts.
const {values: args} = parseArgs({
    args: process.argv.slice(1),
    options: {
        db: {type: "string"},
        version: {type: "string"}
    },
    strict: false,
    allowPositionals: true
});
if (typeof args.db !== "string") {
    throw new Error("The preload needs the database path in --db=");
}

contextBridge.exposeInMainWorld("sqlite", wrapSqlite(openSqlite(args.db)));

const files: FileApi = {
    openFile: options => ipcRenderer.invoke(FILE_CHANNELS.open, options),
    openFiles: options => ipcRenderer.invoke(FILE_CHANNELS.openMany, options),
    saveFile: options => ipcRenderer.invoke(FILE_CHANNELS.save, options),
    pickSavePath: options => ipcRenderer.invoke(FILE_CHANNELS.pickSavePath, options),
    openDataFolder: () => ipcRenderer.invoke(FILE_CHANNELS.openDataFolder)
};
contextBridge.exposeInMainWorld("files", files);

const secrets: SecretApi = {
    encrypt: plaintext => ipcRenderer.invoke(SECRET_CHANNELS.encrypt, plaintext),
    decrypt: base64 => ipcRenderer.invoke(SECRET_CHANNELS.decrypt, base64)
};
contextBridge.exposeInMainWorld("secrets", secrets);

const appWindow: WindowApi = {
    version: typeof args.version === "string" ? args.version : undefined,
    setTitleBarColors: colors => ipcRenderer.send(WINDOW_CHANNELS.setTitleBarColors, colors)
};
contextBridge.exposeInMainWorld("appWindow", appWindow);
