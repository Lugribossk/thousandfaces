import {createRequire} from "node:module";

import {_electron as electron, type ElectronApplication, type Page} from "playwright-core";

import type {Database} from "../../src/db/Database.ts";
import {createSeededDatabaseFile, seedIds} from "../support/testData.ts";

// The electron package's default export is the path of its binary.
const electronPath = createRequire(import.meta.url)("electron") as string;

export type LaunchedApp = {
    app: ElectronApplication;
    /** The app's window. */
    page: Page;
    close: () => Promise<void>;
};

type LaunchOptions = {
    /** The route to open at, with {name} standing for a seeded id. */
    route?: string;
    /** Opens Chromium's devtools protocol on this port, for tools like playwright-cli to attach to. */
    remoteDebuggingPort?: number;
    /** What to fill the database with, the test data unless given. */
    seed?: (db: Database) => void;
};

/** Replaces {name} with the seeded id of that name, e.g. /conversations/{conversation}. */
const resolveSeedRoute = (route: string): string =>
    route.replace(/\{(\w+)\}/g, (match, name: string) =>
        name in seedIds ? seedIds[name as keyof typeof seedIds] : match
    );

/**
 * Starts the app from the sources against a freshly seeded database, opened at the route, and waits for the page to
 * render. It renders offscreen, so nothing appears on the screen while it runs.
 */
export const launchApp = async ({route = "/", remoteDebuggingPort, seed}: LaunchOptions = {}): Promise<LaunchedApp> => {
    const dbFile = await createSeededDatabaseFile(seed);
    const args = ["src/main.ts", `--db=${dbFile}`, `--path=${resolveSeedRoute(route)}`, "--headless"];
    if (remoteDebuggingPort !== undefined) {
        args.push(`--remote-debugging-port=${remoteDebuggingPort}`);
    }
    const app = await electron.launch({executablePath: electronPath, args});
    const page = await app.firstWindow();
    // Offscreen there is no window to size the page, and this also keeps screenshots the same on any monitor.
    await page.setViewportSize({width: 1280, height: 800});
    await page.locator("#root > *").first().waitFor();
    return {app, page, close: () => app.close()};
};
