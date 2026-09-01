import {execSync} from "node:child_process";
import path from "node:path";

import {generate, SqliteDialect} from "kysely-codegen";

import {createDatabase, migrateDatabase} from "./Database.ts";

// This file has to be run with Node rather than Bun since Bun fails to import kysely-codegen.

const db = createDatabase(":memory:");
await migrateDatabase(db);

const outFile = path.join(import.meta.dirname, "schema.ts");

await generate({
    camelCase: true,
    db: db.query,
    dialect: new SqliteDialect(),
    outFile: outFile,
    overrides: {
        columns: {
            "message.role": "'assistant' | 'user'"
        }
    }
});

execSync(`npx --no-install oxlint --fix "${outFile}"`, {stdio: "inherit"});
execSync(`npx --no-install oxfmt --write "${outFile}"`, {stdio: "inherit"});
