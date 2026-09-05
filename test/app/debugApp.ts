// Runs the app headless against a freshly seeded database with the devtools protocol open, for driving it interactively:
//   npm run debug -- [route]
// then in another terminal, with .playwright/cli.config.json pointing at the port:
//   npx playwright-cli attach --cdp=http://localhost:9333
//   npx playwright-cli snapshot
// Stop it with Ctrl+C.
import {launchApp} from "./launchApp.ts";

const port = 9333;
const {close} = await launchApp({route: process.argv[2], remoteDebuggingPort: port});
console.log(
    `Devtools protocol on http://localhost:${port}, attach with: npx playwright-cli attach --cdp=http://localhost:${port}`
);

process.on("SIGINT", () => {
    void close().then(() => process.exit(0));
});
