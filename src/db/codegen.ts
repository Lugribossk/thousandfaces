import {execSync} from "node:child_process";
import path from "node:path";

import {generate, SqliteDialect} from "kysely-codegen";

import {createDb, migrateDb} from "./db.ts";

// This file has to be run with Node rather than Bun since Bun fails to import kysely-codegen.

const db = createDb(":memory:");
await migrateDb(db.query);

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
