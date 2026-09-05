import path from "node:path";
import {parseArgs} from "node:util";

import {render} from "@gpuix/react";
import {memoryLocation} from "wouter/memory-location";

import {Application} from "./Application";
import {SettingsThemeProvider} from "./SettingsThemeProvider.tsx";
import {createDatabase, type Database, migrateDatabase} from "./db/Database.ts";
import {DatabaseProvider} from "./db/DatabaseProvider.ts";
import {openSqlite} from "./db/SqliteHandle.ts";
import {recreateOnReload, keepAcrossReloads} from "./keepAcrossReloads.ts";
import {Llm} from "./llm/Llm.ts";
import {LlmProvider} from "./llm/LlmProvider.ts";
import {configureLogging, getLogger} from "./logging.ts";
import {DialogProvider} from "./ui/Dialog.tsx";
import {TooltipProvider} from "./ui/Tooltip.tsx";
import {HotReloadEventBridge, hotReloadOnEvent} from "./ui/theme/hotReload.tsx";

configureLogging();

keepAcrossReloads("errorHandlers", () => {
    const log = getLogger();
    process.on("uncaughtException", error => {
        log.fatal("Uncaught exception: {error}", {error});
        process.exit(1);
    });
    process.on("unhandledRejection", error => {
        log.fatal("Unhandled promise rejection: {error}", {error});
        process.exit(1);
    });
});

const isProduction = process.env.NODE_ENV === "production";

const {values} = parseArgs({
    // A compiled executable's argv is [exe, ...args]; in dev it is [bun, script, ...args].
    args: process.argv.slice(isProduction ? 1 : 2),
    // --path opens the app at a route, so screenshots of inner screens do not need clicking through.
    options: {db: {type: "string"}, path: {type: "string"}},
    allowPositionals: true
});

// Kept across reloads so the connection is not reopened (and leaked) each time.
const db: Database = await keepAcrossReloads("db", async () => {
    const dbPath =
        values.db ?? (isProduction ? path.join(path.dirname(process.execPath), "db.sqlite") : "target/db.sqlite");

    const db = createDatabase(openSqlite(dbPath));
    await migrateDatabase(db);

    process.on("exit", () => db.close());
    return db;
});

// Kept so a reply being generated is not orphaned by a reload.
const llm: Llm = keepAcrossReloads("llm", () => {
    const llm = new Llm(db);
    llm.recoverInterrupted();
    return llm;
});

// Recreated on reload from the previous one's current path, so the screen survives but the hooks inside belong to the
// current React copy. Keeping the object itself makes every render fail with "Invalid hook call" after a reload.
const location = recreateOnReload("location", (previous: ReturnType<typeof memoryLocation> | undefined) =>
    memoryLocation({path: previous?.history.at(-1) ?? values.path ?? "/", record: true})
);

const Main = () => {
    return (
        <DatabaseProvider value={db}>
            <LlmProvider value={llm}>
                <SettingsThemeProvider>
                    <TooltipProvider>
                        <DialogProvider>
                            <Application location={location} />
                            <HotReloadEventBridge />
                        </DialogProvider>
                    </TooltipProvider>
                </SettingsThemeProvider>
            </LlmProvider>
        </DatabaseProvider>
    );
};

render(<Main />, {
    title: "Thousand Faces",
    width: 1024,
    height: 1024,
    // Agents drive the app with GPUIX_BACKGROUND=1 so the window does not steal focus.
    // It can't also be shown: false since that prevents element queries and taking screenshots.
    focus: process.env.GPUIX_BACKGROUND !== "1",
    // Keep events working across bun --hot reloads, see hotReload.tsx.
    onEvent: hotReloadOnEvent
    // debugFrameOverlay: "minimal"
});
