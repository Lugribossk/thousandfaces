import fs from "node:fs";
import path from "node:path";

import {themeFileSchema} from "./themeDefinition.ts";

// Writes the JSON Schema for theme files, so editors can check and complete them. Run with npm run generate:theme-schema.
const outFile = path.join(import.meta.dirname, "../../../assets/themes/theme.schema.json");
const schema = {$schema: "https://json-schema.org/draft/2020-12/schema", ...themeFileSchema};
fs.writeFileSync(outFile, `${JSON.stringify(schema, null, 4)}\n`);
console.log(`Wrote ${outFile}`);
