import {contextBridge} from "electron";

import {openSqlite} from "../db/SqliteHandle.ts";

import {wrapHandle} from "./sqliteBridge.ts";

// The preload has Node, so the database is opened here and the renderer reaches it through the context bridge without
// nodeIntegration. Main passes the path, see main.ts.
const dbPath = process.argv.find(arg => arg.startsWith("--db="))?.slice("--db=".length);
if (!dbPath) {
    throw new Error("The preload needs the database path in --db=");
}

contextBridge.exposeInMainWorld("sqlite", wrapHandle(openSqlite(dbPath)));
