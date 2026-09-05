// Screenshots a route of the app running against a freshly seeded database:
//   npm run screenshot -- <route> [name.png]
// {name} in the route is replaced with the seeded id of that name, e.g. /conversations/{conversation}.
// The image is written to target/seeded/.
import {spawn} from "node:child_process";
import {createRequire} from "node:module";
import path from "node:path";

import {createSeededDatabaseFile, seedIds, seedOutputDir} from "./seed.ts";

// The electron package's default export is the path of its binary.
const electronPath = createRequire(import.meta.url)("electron") as string;

const route = (process.argv[2] ?? "/").replace(/\{(\w+)\}/g, (match, name: string) =>
    name in seedIds ? seedIds[name as keyof typeof seedIds] : match
);
const out = path.join(seedOutputDir, path.basename(process.argv[3] ?? "screenshot.png"));

const dbFile = await createSeededDatabaseFile();
const electron = spawn(
    electronPath,
    ["src/electron/main.ts", `--db=${dbFile}`, `--path=${route}`, `--screenshot=${out}`],
    {stdio: "inherit"}
);
electron.on("exit", code => {
    console.log(`Wrote ${out} for ${route}`);
    process.exit(code ?? 1);
});
