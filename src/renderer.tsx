// The fonts of the built-in serif themes.
import "@fontsource-variable/literata";
import "@fontsource-variable/lora";
import i18next from "i18next";
import {StrictMode} from "react";
import {createRoot} from "react-dom/client";

import {Application} from "./Application.tsx";
import {LanguageFromDb} from "./app/LanguageFromDb.tsx";
import {StartupError} from "./app/StartupError.tsx";
import {ThemeFromDbProvider} from "./app/ThemeFromDbProvider.tsx";
import {configureI18n, systemLanguage} from "./app/i18n.ts";
import {applyLogLevel, configureLogging, getLogger} from "./app/logging.ts";
import {createDatabase, migrateDatabase} from "./db/Database.ts";
import {DatabaseProvider} from "./db/useDb.ts";
import "./electron/api.ts";
import {unwrapSqlite} from "./electron/sqliteWrapper.ts";
import {ActiveModelStore} from "./llm/ActiveModelStore.ts";
import {Llm} from "./llm/Llm.ts";
import {ManagedServerStore} from "./llm/ManagedServerStore.ts";
import {ActiveTtsStore} from "./llm/tts/ActiveTtsStore.ts";
import {Tts} from "./llm/tts/Tts.ts";
import {ActiveTtsProvider} from "./llm/tts/useActiveTts.ts";
import {TtsProvider} from "./llm/tts/useTts.ts";
import {ActiveModelProvider} from "./llm/useActiveModel.ts";
import {LlmProvider} from "./llm/useLlm.ts";
import {ManagedServerProvider} from "./llm/useManagedServer.ts";
import {ThemeProvider} from "./ui/theme/ThemeProvider.tsx";
import {builtinThemes} from "./ui/theme/themeDefinition.ts";

// The italics need to be loaded separately.
import "@fontsource-variable/literata/wght-italic.css";
import "@fontsource-variable/lora/wght-italic.css";

configureLogging("warning");
const log = getLogger("ui");

const root = createRoot(document.getElementById("root")!);
let logLevelApplied = false;

try {
    const db = createDatabase(unwrapSqlite(window.sqlite)).withProfiling();
    await migrateDatabase(db, () => window.files.backUpDatabaseBeforeUpdate());
    applyLogLevel(db.findUnique(db.query.selectFrom("setting").select("logLevel")).logLevel);
    logLevelApplied = true;

    const activeModel = new ActiveModelStore(db);
    const managedServer = new ManagedServerStore(db, activeModel, window.servers);
    const llm = new Llm(db, activeModel);
    llm.recoverInterrupted();
    const activeTts = new ActiveTtsStore(db);
    const tts = new Tts(db, activeTts, llm);

    // A fresh database has no settings. The first start selects a theme that matches the system's light or dark
    // setting (which Chromium reports through this media query) and the system's language when it matches an existing translation.
    if (db.findUnique(db.query.selectFrom("setting").select("themeId")).themeId === null) {
        const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
        const theme = db.findOne(
            db.query
                .selectFrom("theme")
                .select("id")
                .where("name", "=", dark ? "Umber" : "Sepia")
        );
        const language = systemLanguage();
        db.run(db.query.updateTable("setting").set({themeId: theme?.id, language}).where("id", "=", 1));

        log.info("First start on a {scheme} system in {language}, using the {theme} theme", {
            scheme: dark ? "dark" : "light",
            language,
            theme: dark ? "Umber" : "Sepia"
        });
    }

    configureI18n(db.findUnique(db.query.selectFrom("setting").select("language")).language);

    root.render(
        <StrictMode>
            <DatabaseProvider value={db}>
                <ActiveModelProvider value={activeModel}>
                    <ManagedServerProvider value={managedServer}>
                        <LlmProvider value={llm}>
                            <ActiveTtsProvider value={activeTts}>
                                <TtsProvider value={tts}>
                                    <ThemeFromDbProvider>
                                        <LanguageFromDb />
                                        <Application />
                                    </ThemeFromDbProvider>
                                </TtsProvider>
                            </ActiveTtsProvider>
                        </LlmProvider>
                    </ManagedServerProvider>
                </ActiveModelProvider>
            </DatabaseProvider>
        </StrictMode>
    );
} catch (error) {
    log.error("Startup failed: {error}", {error});
    // Main holds its lines until it knows the level, and without the setting this error should still reach the file.
    if (!logLevelApplied && "logFile" in window) {
        window.logFile.setLevel("warning");
    }
    // The language setting is in the database, which may be what failed.
    if (!i18next.isInitialized) {
        configureI18n(systemLanguage());
    }
    root.render(
        <ThemeProvider definition={builtinThemes[0]!}>
            <StartupError error={error} />
        </ThemeProvider>
    );
}
