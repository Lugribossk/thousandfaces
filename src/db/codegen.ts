import path from "node:path";

import {generate, SqliteDialect} from "kysely-codegen";

import {createDb} from "./db.ts";

// This file has to be run with Node rather than Bun since Bun fails to import kysely-codegen.

const db = createDb("target/db.sqlite");

await generate({
    camelCase: true,
    db: db.query,
    dialect: new SqliteDialect(),
    outFile: path.join(import.meta.dirname, "schema.ts"),
    overrides: {}
});
