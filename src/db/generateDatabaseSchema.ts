import {execSync} from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import {generate, SqliteDialect} from "kysely-codegen";

import {createDatabase, migrateDatabase} from "./Database.ts";
import {openSqlite} from "./SqliteHandle.ts";
import {jsonColumnImports, jsonColumns} from "./jsonColumns.ts";
import {addComments} from "./schemaComments.ts";

const snakeCase = (name: string): string => name.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);

/** JSON columns are selected as their parsed type but still written as the JSON string. */
const jsonColumnOverrides = Object.fromEntries(
    Object.entries(jsonColumns).flatMap(([table, columns]) =>
        Object.entries(columns).map(([column, type]) => {
            const written = type.endsWith("| null") ? "string | null" : "string";
            return [`${snakeCase(table)}.${snakeCase(column)}`, `ColumnType<${type}, ${written}, ${written}>`];
        })
    )
);

const db = createDatabase(openSqlite(":memory:"));
await migrateDatabase(db);

const outFile = path.join(import.meta.dirname, "schema.ts");

await generate({
    camelCase: true,
    db: db.query,
    dialect: new SqliteDialect(),
    outFile: outFile,
    overrides: {
        // Override keys use the actual database column names.
        columns: {
            "message.role": "'assistant' | 'user'",
            // SQLite has no boolean type; strict tables store them as 0/1 integers.
            "connection.type": "Generated<'text' | 'tts'>",
            "connection.thinking": "Generated<0 | 1>",
            "connection.vision": "Generated<0 | 1>",
            "connection.managed": "'installed' | 'external' | null",
            "character.voice_mode": "Generated<'none' | 'description' | 'sample'>",
            "conversation.read_aloud": "Generated<0 | 1>",
            "theme.builtin": "Generated<0 | 1>",
            "lore_entry.constant": "Generated<0 | 1>",
            "lore_entry.enabled": "Generated<0 | 1>",
            "lore_entry.use_regex": "Generated<0 | 1>",
            "lore_entry.selective_logic": "Generated<'and_any' | 'and_all' | 'not_any' | 'not_all'>",
            "prompt_snippet.default_on": "Generated<0 | 1>",
            "prompt_snippet.position": "Generated<'system' | 'end'>",
            "setting.log_level": "Generated<'off' | 'error' | 'warning' | 'info' | 'debug' | 'trace'>",
            // node:sqlite reads blobs as Uint8Array.
            "image.data": "Uint8Array",
            "voice_sample.data": "Uint8Array",
            ...jsonColumnOverrides
        }
    }
});

execSync(`npx --no-install oxlint --fix "${outFile}"`, {stdio: "inherit"});
execSync(`npx --no-install oxfmt --write "${outFile}"`, {stdio: "inherit"});
// After formatting so the lines the comments attach to have their final shape.
const addImports = (source: string): string =>
    source.replace(
        'import type {ColumnType} from "kysely";',
        ['import type {ColumnType} from "kysely";', "", ...jsonColumnImports].join("\n")
    );

fs.writeFileSync(outFile, addComments(addImports(fs.readFileSync(outFile, "utf8"))));
execSync(`npx --no-install oxfmt --write "${outFile}"`, {stdio: "inherit"});
