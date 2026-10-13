import {parseArgs} from "node:util";

import {contextBridge, ipcRenderer} from "electron";

import {openSqlite} from "../db/SqliteHandle.ts";

import {
    type FileApi,
    FILE_CHANNELS,
    type SecretApi,
    SECRET_CHANNELS,
    type ServerApi,
    SERVER_CHANNELS,
    type ServerProgram,
    type ServerState,
    type WindowApi,
    WINDOW_CHANNELS
} from "./api.ts";
import {wrapSqlite} from "./sqliteWrapper.ts";

// The preload has Node, so the database is opened here and the renderer reaches it through the context bridge without
// nodeIntegration. Main passes the path in among Chromium's own flags for the renderer process, see main.ts.
const {values: args} = parseArgs({
    args: process.argv.slice(1),
    options: {
        db: {type: "string"},
        page: {type: "string"},
        version: {type: "string"}
    },
    strict: false,
    allowPositionals: true
});

const exposeApis = (dbPath: string) => {
    contextBridge.exposeInMainWorld("sqlite", wrapSqlite(openSqlite(dbPath)));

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

    // Main's messages are written for the user, without the channel Electron puts in front of them.
    const invoke = (channel: string, ...invokeArgs: unknown[]) =>
        ipcRenderer.invoke(channel, ...invokeArgs).catch((error: unknown) => {
            const message = error instanceof Error ? error.message : String(error);
            throw new Error(message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
        });
    const servers: ServerApi = {
        plan: program => invoke(SERVER_CHANNELS.plan, program),
        install: program => invoke(SERVER_CHANNELS.install, program),
        findExternal: program => invoke(SERVER_CHANNELS.findExternal, program),
        pickExternal: program => invoke(SERVER_CHANNELS.pickExternal, program),
        start: (program, run) => invoke(SERVER_CHANNELS.start, program, run),
        stop: program => invoke(SERVER_CHANNELS.stop, program),
        state: program => invoke(SERVER_CHANNELS.state, program),
        subscribe: listener => {
            const handler = (_event: unknown, program: ServerProgram, state: ServerState) => listener(program, state);
            ipcRenderer.on(SERVER_CHANNELS.changed, handler);
            return () => ipcRenderer.off(SERVER_CHANNELS.changed, handler);
        }
    };
    contextBridge.exposeInMainWorld("servers", servers);

    const appWindow: WindowApi = {
        version: typeof args.version === "string" ? args.version : undefined,
        setTitleBarColors: colors => ipcRenderer.send(WINDOW_CHANNELS.setTitleBarColors, colors)
    };
    contextBridge.exposeInMainWorld("appWindow", appWindow);
};

if (typeof args.db !== "string" || typeof args.page !== "string") {
    throw new Error("The preload needs the database path in --db= and the page URL in --page=");
}
// This also runs for the window's initial about:blank, in a process Chromium replaces with a new one for our page since
// that is cross-origin isolated. Opening the database there too can make the page's own open fail as locked.
if (location.href.startsWith(args.page)) {
    exposeApis(args.db);
}
