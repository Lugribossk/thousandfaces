// The fonts of the built-in serif themes, bundled so they work offline.
import "@fontsource-variable/literata";
import "@fontsource-variable/lora";
import {StrictMode} from "react";
import {createRoot} from "react-dom/client";

import {Application} from "./Application.tsx";
import {SettingsThemeProvider} from "./app/SettingsThemeProvider.tsx";
import {configureLogging, getLogger} from "./app/logging.ts";
import {createDatabase, migrateDatabase} from "./db/Database.ts";
import {DatabaseProvider} from "./db/DatabaseProvider.ts";
import "./electron/bridges.ts";
import {bridgedSqlite} from "./electron/sqliteBridge.ts";
import {ActiveModelProvider} from "./llm/ActiveModelProvider.ts";
import {ActiveModelStore} from "./llm/ActiveModelStore.ts";
import {Llm} from "./llm/Llm.ts";
import {LlmProvider} from "./llm/LlmProvider.ts";

// The italics come separately, and the actions in messages are set in them.
import "@fontsource-variable/literata/wght-italic.css";
import "@fontsource-variable/lora/wght-italic.css";

configureLogging();

const db = createDatabase(bridgedSqlite(window.sqlite));
await migrateDatabase(db);

const activeModel = new ActiveModelStore(db);
const llm = new Llm(db, activeModel);
llm.recoverInterrupted();

// A fresh database has no theme picked; the first start takes the serif one matching the system's light or dark setting,
// which Chromium reports through this media query.
if (db.findUnique(db.query.selectFrom("setting").select("themeId")).themeId === null) {
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = db.findOne(
        db.query
            .selectFrom("theme")
            .select("id")
            .where("name", "=", dark ? "Umber" : "Sepia")
    );
    if (theme) {
        db.run(db.query.updateTable("setting").set({themeId: theme.id}).where("id", "=", 1));
        getLogger("ui").info("First start on a {scheme} system, using the {theme} theme", {
            scheme: dark ? "dark" : "light",
            theme: dark ? "Umber" : "Sepia"
        });
    }
}

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <DatabaseProvider value={db}>
            <ActiveModelProvider value={activeModel}>
                <LlmProvider value={llm}>
                    <SettingsThemeProvider>
                        <Application />
                    </SettingsThemeProvider>
                </LlmProvider>
            </ActiveModelProvider>
        </DatabaseProvider>
    </StrictMode>
);
