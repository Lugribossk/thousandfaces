import {dlopen, FFIType} from "bun:ffi";
import path from "node:path";
import {parseArgs} from "node:util";

import {render} from "@gpuix/react";

import {Application} from "./Application";
import {DbContextProvider} from "./db/DbContext";
import {createDb, type DatabaseWrapper, migrateDb} from "./db/db.ts";
import {DialogProvider} from "./ui/Dialog.tsx";
import {ThemeProvider} from "./ui/theme/ThemeProvider.tsx";
import {HotReloadEventBridge, hotReloadOnEvent} from "./ui/theme/hotReload.tsx";

if (process.platform === "win32") {
    const user32 = dlopen("user32.dll", {
        SetProcessDpiAwarenessContext: {args: [FFIType.i64], returns: FFIType.bool}
    });
    // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
    user32.symbols.SetProcessDpiAwarenessContext(-4);
}

const {values} = parseArgs({
    // A compiled executable's argv is [exe, ...args]; in dev it is [bun, script, ...args].
    args: process.argv.slice(Bun.isStandaloneExecutable ? 1 : 2),
    options: {db: {type: "string"}},
    allowPositionals: true
});

// Cache the database connection on globalThis so it survives `bun --hot` reloads instead of opening (and leaking) a new one each time.
// This does have the annoying sideeffect of needing a full application restart to pick up changes to the DatabaseWrapper class.
if (!(globalThis as any).__db) {
    const dbPath =
        values.db ??
        (Bun.isStandaloneExecutable ? path.join(path.dirname(process.execPath), "db.sqlite") : "target/db.sqlite");

    const db = createDb(dbPath);
    await migrateDb(db.query);
    (globalThis as any).__db = db;

    process.on("exit", () => db.close());
}

const db = (globalThis as any).__db as DatabaseWrapper;

const Main = () => {
    return (
        <DbContextProvider value={db}>
            <ThemeProvider>
                <DialogProvider>
                    <Application />
                    <HotReloadEventBridge />
                </DialogProvider>
            </ThemeProvider>
        </DbContextProvider>
    );
};

render(<Main />, {
    title: "hello world",
    width: 800,
    height: 600,
    // Agents drive the app with GPUIX_BACKGROUND=1 so the window does not steal focus.
    focus: process.env.GPUIX_BACKGROUND !== "1",
    // Keep events working across bun --hot reloads, see hotReload.tsx.
    onEvent: hotReloadOnEvent
});
