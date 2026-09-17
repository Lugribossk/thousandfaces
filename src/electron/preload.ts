import {parseArgs} from "node:util";

import {contextBridge, ipcRenderer} from "electron";

import {openSqlite} from "../db/SqliteHandle.ts";

import {type FileBridge, fileChannels} from "./fileBridge.ts";
import {wrapHandle} from "./sqliteBridge.ts";
import {type WindowBridge, windowChannels} from "./windowBridge.ts";

// The preload has Node, so the database is opened here and the renderer reaches it through the context bridge without
// nodeIntegration. Main passes the path in among Chromium's own flags for the renderer process, see main.ts.
const {values: args} = parseArgs({
    args: process.argv.slice(1),
    options: {db: {type: "string"}},
    strict: false,
    allowPositionals: true
});
if (typeof args.db !== "string") {
    throw new Error("The preload needs the database path in --db=");
}

contextBridge.exposeInMainWorld("sqlite", wrapHandle(openSqlite(args.db)));

const files: FileBridge = {
    openFile: options => ipcRenderer.invoke(fileChannels.open, options),
    openFiles: options => ipcRenderer.invoke(fileChannels.openMany, options),
    saveFile: options => ipcRenderer.invoke(fileChannels.save, options),
    pickSavePath: options => ipcRenderer.invoke(fileChannels.pickSavePath, options)
};
contextBridge.exposeInMainWorld("files", files);

const appWindow: WindowBridge = {
    setTitleBarColors: colors => ipcRenderer.send(windowChannels.setTitleBarColors, colors)
};
contextBridge.exposeInMainWorld("appWindow", appWindow);
