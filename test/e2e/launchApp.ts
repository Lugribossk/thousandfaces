import fs from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";

import {_electron as electron, type ElectronApplication, errors, type Page} from "playwright-core";

import type {Database} from "../../src/db/Database.ts";
import {createSeededDatabaseFile, seedIds} from "../support/testData.ts";

// The electron package's default export is the path of its binary.
const electronPath = createRequire(import.meta.url)("electron") as string;

const root = path.join(import.meta.dirname, "../..");
const {name} = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as {name: string};
// Where package.ts leaves the exe, see there.
const packageDir = path.join(root, "target/package", `${name}-${process.platform}-${process.arch}`);
const packagedExe =
    process.platform === "darwin"
        ? path.join(packageDir, `${name}.app/Contents/MacOS/${name}`)
        : path.join(packageDir, process.platform === "win32" ? `${name}.exe` : name);
/** Where the packaged app logs, also when given a database elsewhere. */
export const packagedLogFile = path.join(path.dirname(packagedExe), "data", "app.log");

export type LaunchedApp = {
    app: ElectronApplication;
    /** The app's window. */
    page: Page;
    /** The database the app was started with. */
    dbFile: string;
    close: () => Promise<void>;
};

type LaunchOptions = {
    /** The route to open at, with {name} standing for a seeded id. */
    route?: string;
    /** Opens Chromium's devtools protocol on this port, for tools like playwright-cli to attach to. */
    remoteDebuggingPort?: number;
    /** What to fill the database with, the test data unless given. */
    seed?: (db: Database) => void;
    /** Runs the exe from `npm run build` rather than the sources, for what only shows packaged, like the app: scheme. */
    packaged?: boolean;
};

// Short enough that a retried launch still fits in the test timeout, a normal start takes under a second.
const startupTimeoutMs = 10000;

/** Replaces {name} with the seeded id of that name, e.g. /conversations/{conversation}. */
const resolveSeedRoute = (route: string): string =>
    route.replace(/\{(\w+)\}/g, (match, seedName: string) =>
        seedName in seedIds ? seedIds[seedName as keyof typeof seedIds] : match
    );

/**
 * Starts the app against a freshly seeded database, opened at the route, and waits for the page to render. It renders
 * offscreen, so nothing appears on the screen while it runs.
 */
export const launchApp = async ({
    route = "/",
    remoteDebuggingPort,
    seed,
    packaged = false
}: LaunchOptions = {}): Promise<LaunchedApp> => {
    if (packaged && !fs.existsSync(packagedExe)) {
        throw new Error(`No packaged app at ${packagedExe}, run npm run build first`);
    }
    const dbFile = await createSeededDatabaseFile(seed);
    const args = [`--db=${dbFile}`, `--path=${resolveSeedRoute(route)}`, "--headless"];
    if (remoteDebuggingPort !== undefined) {
        args.push(`--remote-debugging-port=${remoteDebuggingPort}`);
    }
    const options = packaged
        ? {executablePath: packagedExe, args, timeout: startupTimeoutMs}
        : {executablePath: electronPath, args: ["src/main.ts", ...args], timeout: startupTimeoutMs};
    let app: ElectronApplication;
    try {
        app = await electron.launch(options);
    } catch (error) {
        // Now and then Playwright never finishes attaching, while the app itself has started fine. Likely since the
        // cross-origin isolation headers move the page to a new renderer process right as it attaches.
        if (!(error instanceof errors.TimeoutError)) {
            throw error;
        }
        app = await electron.launch(options);
    }
    try {
        // Well within the test timeout, so a start that hangs still gets closed here. A packaged app left running holds
        // the single instance lock, and every later launch would quit at once.
        const page = await app.firstWindow({timeout: startupTimeoutMs});
        // Offscreen there is no window to size the page, and this also keeps screenshots the same on any monitor.
        await page.setViewportSize({width: 1280, height: 800});
        await page.locator("#root > *").first().waitFor({timeout: startupTimeoutMs});
        return {app, page, dbFile, close: () => app.close()};
    } catch (error) {
        await app.close();
        throw error;
    }
};
