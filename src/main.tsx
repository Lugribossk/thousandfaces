import path from "node:path";
import {parseArgs} from "node:util";

import {render} from "@gpuix/react";

import {Application} from "./Application";
import {createDatabase, type Database, migrateDatabase} from "./db/Database.ts";
import {DatabaseProvider} from "./db/DatabaseProvider.ts";
import {DialogProvider} from "./ui/Dialog.tsx";
import {TooltipProvider} from "./ui/Tooltip.tsx";
import {ThemeProvider} from "./ui/theme/ThemeProvider.tsx";
import {HotReloadEventBridge, hotReloadOnEvent} from "./ui/theme/hotReload.tsx";

const {values} = parseArgs({
    // A compiled executable's argv is [exe, ...args]; in dev it is [bun, script, ...args].
    args: process.argv.slice(Bun.isStandaloneExecutable ? 1 : 2),
    options: {db: {type: "string"}},
    allowPositionals: true
});

// Cache the database connection on globalThis so it survives `bun --hot` reloads instead of opening (and leaking) a new one each time.
// This does have the annoying sideeffect of needing a full application restart to pick up changes to the Database class.
if (!(globalThis as any).__db) {
    const dbPath =
        values.db ??
        (Bun.isStandaloneExecutable ? path.join(path.dirname(process.execPath), "db.sqlite") : "target/db.sqlite");

    const db = createDatabase(dbPath);
    await migrateDatabase(db);
    (globalThis as any).__db = db;

    process.on("exit", () => db.close());
}

const db = (globalThis as any).__db as Database;

const Main = () => {
    return (
        <DatabaseProvider value={db}>
            <ThemeProvider>
                <TooltipProvider>
                    <DialogProvider>
                        <Application />
                        <HotReloadEventBridge />
                    </DialogProvider>
                </TooltipProvider>
            </ThemeProvider>
        </DatabaseProvider>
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
