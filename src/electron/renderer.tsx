/** @jsxImportSource react */
/// <reference lib="dom" />
import {createRoot} from "react-dom/client";

import {createDatabase, migrateDatabase} from "../db/Database.ts";
import {DatabaseProvider, useDb} from "../db/DatabaseProvider.ts";
import {configureLogging} from "../logging.ts";

import {bridgedSqlite, type SqliteBridge} from "./sqliteBridge.ts";

declare global {
    // Merging into the built-in Window only works with an interface.
    // oxlint-disable-next-line typescript/consistent-type-definitions
    interface Window {
        /** The database handle the preload exposes, see preload.ts. */
        sqlite: SqliteBridge;
    }
}

configureLogging();

const db = createDatabase(bridgedSqlite(window.sqlite));
await migrateDatabase(db);

// Stands in for the application until the pages are ported.
const Characters = () => {
    const db = useDb("character");
    const characters = db.findAll(db.query.selectFrom("character").select(["id", "name"]).orderBy("name"));

    const add = () => {
        db.run(
            db.query
                .insertInto("character")
                .values({name: `Character ${characters.length + 1}`, prompt: "", greetings: "[]"})
        );
    };

    return (
        <div style={{fontFamily: "system-ui", padding: 16}}>
            <button onClick={add}>Add character</button>
            <ul>
                {characters.map(c => (
                    <li key={c.id}>{c.name}</li>
                ))}
            </ul>
        </div>
    );
};

createRoot(document.getElementById("root")!).render(
    <DatabaseProvider value={db}>
        <Characters />
    </DatabaseProvider>
);
