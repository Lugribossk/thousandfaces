// Screenshots a route of the app running against a freshly seeded database:
//   npm run screenshot -- <route> [name.png] [testId to wait for]
// {name} in the route is replaced with the seeded id of that name, e.g. /conversations/{conversation}.
// The image is written to target/seeded/.
import path from "node:path";

import {seedOutputDir} from "../support/testData.ts";

import {launchApp} from "./launchApp.ts";

const route = process.argv[2] ?? "/";
const out = path.join(seedOutputDir, path.basename(process.argv[3] ?? "screenshot.png"));
const waitFor = process.argv[4];

const {page, close} = await launchApp({route});
if (waitFor) {
    await page.getByTestId(waitFor).waitFor();
}
// Transitions are frozen so the frame is deterministic, instead of sleeping for them to settle.
await page.screenshot({path: out, animations: "disabled"});
await close();
console.log(`Wrote ${out} for ${route}`);
