import {StrictMode} from "react";
import {createRoot} from "react-dom/client";

import {Application} from "./Application.tsx";
import {SettingsThemeProvider} from "./SettingsThemeProvider.tsx";
import {createDatabase, migrateDatabase} from "./db/Database.ts";
import {DatabaseProvider} from "./db/DatabaseProvider.ts";
import "./electron/bridges.ts";
import {bridgedSqlite} from "./electron/sqliteBridge.ts";
import {Llm} from "./llm/Llm.ts";
import {LlmProvider} from "./llm/LlmProvider.ts";
import {configureLogging} from "./logging.ts";

configureLogging();

const db = createDatabase(bridgedSqlite(window.sqlite));
await migrateDatabase(db);

const llm = new Llm(db);
llm.recoverInterrupted();

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <DatabaseProvider value={db}>
            <LlmProvider value={llm}>
                <SettingsThemeProvider>
                    <Application />
                </SettingsThemeProvider>
            </LlmProvider>
        </DatabaseProvider>
    </StrictMode>
);
