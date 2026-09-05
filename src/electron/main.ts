import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {parseArgs} from "node:util";

import {app, BrowserWindow, dialog, ipcMain, net, protocol, session, shell} from "electron";

import {fileChannels, type OpenFileOptions, type PickedFile, type SaveFileOptions} from "./fileBridge.ts";

/**
 * Set by the build, see vite.main.config.ts, which puts the renderer's files next to this one. Otherwise this is a dev run
 * straight from the sources, which starts Vite's dev server for the renderer and loads the preload as TypeScript, which
 * Electron's Node strips the types from.
 */
const built = process.env.NODE_ENV === "production";
const rendererDir = path.join(import.meta.dirname, "renderer");

/**
 * Arguments for scripts that drive the app. Electron passes its own flags along too, so unknown ones are let through
 * rather than rejected. A packaged app's argv is [exe, ...args]; otherwise it is [electron, script, ...args].
 */
const {values: args} = parseArgs({
    args: process.argv.slice(app.isPackaged ? 1 : 2),
    options: {
        /** The database file, instead of the one in the user's data folder. */
        db: {type: "string"},
        /** The route to open at. */
        path: {type: "string"},
        /** Capture the page into this PNG file once it has loaded and exit, with the window kept hidden. */
        screenshot: {type: "string"}
    },
    strict: false,
    allowPositionals: true
});
const stringArg = (value: string | boolean | undefined): string | undefined =>
    typeof value === "string" ? value : undefined;

/**
 * The renderer only ever runs our own code and must never load or navigate to anything remote. The policy enforces that
 * mechanically: no scripts, frames or plugins from anywhere but our origin, and images only from local sources. Network
 * requests stay open since the LLM endpoints are whatever the user configured. The websocket is Vite's hot reload.
 */
const contentSecurityPolicy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' http: https:${built ? "" : " ws://localhost:*"}`,
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'"
].join("; ");

/**
 * The built renderer is served on its own scheme rather than from file:, which has no proper origin: module scripts fail
 * its CORS check and 'self' in the policy would mean nothing. Registered before the app is ready as Electron requires.
 */
const appScheme = "app";
protocol.registerSchemesAsPrivileged([{scheme: appScheme, privileges: {standard: true, secure: true}}]);

const startDevServer = async (): Promise<string> => {
    // Imported here so a build can leave Vite out entirely.
    const {createServer} = await import("vite");
    const vite = await createServer({configFile: path.join(import.meta.dirname, "vite.renderer.config.ts")});
    await vite.listen();
    const url = vite.resolvedUrls?.local[0];
    if (!url) {
        throw new Error("Vite did not start");
    }
    return url;
};

// The file dialogs and the reading and writing that goes with them, see fileBridge.ts.
ipcMain.handle(fileChannels.open, async (event, options: OpenFileOptions): Promise<PickedFile | undefined> => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, {
        title: options.title,
        filters: options.filters,
        properties: ["openFile"]
    });
    const file = result.filePaths[0];
    if (result.canceled || !file) {
        return undefined;
    }
    return {name: path.basename(file), data: await fs.promises.readFile(file)};
});
ipcMain.handle(fileChannels.save, async (event, options: SaveFileOptions): Promise<boolean> => {
    const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender)!, {
        title: options.title,
        filters: options.filters,
        defaultPath: options.defaultName
    });
    if (result.canceled || !result.filePath) {
        return false;
    }
    await fs.promises.writeFile(result.filePath, options.data);
    return true;
});

app.whenReady().then(async () => {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({responseHeaders: {...details.responseHeaders, "Content-Security-Policy": [contentSecurityPolicy]}});
    });

    // The app is installed by unzipping, so its data lives in a folder next to the executable rather than in the user's
    // profile. Runs from the sources or the build output keep theirs in target, with npm running from the project root.
    const dataDir = app.isPackaged
        ? path.join(path.dirname(app.getPath("exe")), "data")
        : path.join(process.cwd(), "target/data");
    const dbPath = stringArg(args.db) ?? path.join(dataDir, "db.sqlite");
    console.log("Database:", dbPath);

    const screenshotPath = stringArg(args.screenshot);

    const win = new BrowserWindow({
        width: 1024,
        height: 768,
        show: !screenshotPath,
        webPreferences: {
            // A hidden window only paints, and so can be captured, when not throttled.
            backgroundThrottling: !screenshotPath,
            contextIsolation: true,
            // The preload needs Node for node:sqlite; the renderer itself gets none.
            sandbox: false,
            preload: path.join(import.meta.dirname, built ? "preload.mjs" : "preload.ts"),
            // The preload opens the database, see preload.ts.
            additionalArguments: [`--db=${dbPath}`]
        }
    });

    // Links open in the system browser, and the window itself only ever shows our page.
    win.webContents.setWindowOpenHandler(({url}) => {
        if (url.startsWith("https://")) {
            void shell.openExternal(url);
        }
        return {action: "deny"};
    });
    win.webContents.on("will-navigate", event => event.preventDefault());
    // Renderer output shows up in the terminal, so runs without the dev tools open are debuggable too.
    win.webContents.on("console-message", event => console.log(`[renderer ${event.level}]`, event.message));
    win.webContents.on("preload-error", (_event, preloadPath, error) =>
        console.error("Preload failed:", preloadPath, error)
    );
    win.webContents.on("did-fail-load", (_event, code, description, url) =>
        console.error("Load failed:", code, description, url)
    );
    win.webContents.on("did-finish-load", () => {
        console.log("Loaded", win.webContents.getURL());
        if (screenshotPath) {
            // Long enough for the page's data to load and its transitions to end.
            setTimeout(async () => {
                const image = await win.webContents.capturePage();
                await fs.promises.writeFile(screenshotPath, image.toPNG());
                console.log("Wrote", screenshotPath);
                app.quit();
            }, 1500);
        }
    });

    let url: string;
    if (built) {
        protocol.handle(appScheme, request => {
            const {pathname} = new URL(request.url);
            const file = path.join(rendererDir, pathname === "/" ? "index.html" : pathname);
            // Only files under the renderer folder, in case of a path with .. in it.
            if (!path.resolve(file).startsWith(rendererDir)) {
                return new Response("Not found", {status: 404});
            }
            return net.fetch(pathToFileURL(file).toString());
        });
        url = `${appScheme}://renderer/`;
    } else {
        url = await startDevServer();
    }
    // The router keeps the route in the hash, see Application.tsx.
    const route = stringArg(args.path);
    await win.loadURL(route ? `${url}#${route}` : url);
});

app.on("window-all-closed", () => app.quit());
