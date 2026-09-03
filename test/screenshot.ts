// Screenshots a route of the app running against a freshly seeded database:
//   npm run screenshot -- <route> [name.png] [testId to wait for]
// {name} in the route is replaced with the seeded id of that name, e.g. /conversations/{conversation}.
// The image is written to target/seeded/.
import path from "node:path";

import {launch} from "@gpuix/react/automation";

import {createSeededDatabaseFile, seedIds, seedOutputDir} from "./seed.ts";

const route = (process.argv[2] ?? "/").replace(/\{(\w+)\}/g, (match, name: string) =>
    name in seedIds ? seedIds[name as keyof typeof seedIds] : match
);
const out = path.join(seedOutputDir, path.basename(process.argv[3] ?? "screenshot.png"));
const waitFor = process.argv[4] ?? "back";

const dbFile = await createSeededDatabaseFile();
const app = await launch({
    command: "bun",
    args: ["src/main.tsx", "--db", dbFile, "--path", route],
    env: {GPUIX_BACKGROUND: "1"}
});
await app.getByTestId(waitFor).waitFor({timeoutMs: 15000});
// Give animations and the first paint after data loading a moment to settle.
await new Promise(resolve => setTimeout(resolve, 1000));
await app.screenshot({path: out});
await app.close();
console.log(`Wrote ${out} for ${route}`);
process.exit(0);
