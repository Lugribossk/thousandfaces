import {createHash} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {parseArgs} from "node:util";

import {app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session, shell} from "electron";

import {fileChannels, type OpenFileOptions, type PickedFile, type SaveFileOptions} from "./electron/fileBridge.ts";

const built = process.env.NODE_ENV === "production";
const rendererDir = path.join(import.meta.dirname, "renderer");

/**
 * Arguments for scripts that drive the app. Electron passes its own flags along too, so unknown ones are let through
 * rather than rejected. A packaged app's argv is [exe, ...args]; otherwise it is [electron, script, ...args].
 */
const {values: args} = parseArgs({
    args: process.argv.slice(app.isPackaged ? 1 : 2),
    options: {
        /** The database file, instead of the one in the app's data folder. */
        db: {type: "string"},
        /** The route to open at. */
        path: {type: "string"},
        /** Render offscreen without a window, for scripted runs driven through the devtools protocol. */
        headless: {type: "boolean"}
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
const contentSecurityPolicy = (inlineScriptHashes: string[]): string =>
    [
        "default-src 'self'",
        ["script-src 'self'", ...inlineScriptHashes].join(" "),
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

type DevServer = {
    url: string;
    /** CSP hashes of the inline scripts Vite adds to the page, like the React Fast Refresh preamble. */
    inlineScriptHashes: string[];
};

const startDevServer = async (): Promise<DevServer> => {
    // Imported here so a build can leave Vite out entirely.
    const {createServer} = await import("vite");
    const vite = await createServer({
        configFile: path.join(import.meta.dirname, "electron/vite.renderer.config.ts")
    });
    await vite.listen();
    const url = vite.resolvedUrls?.local[0];
    if (!url) {
        throw new Error("Vite did not start");
    }
    // The same transform the server applies when serving the page, so the hashes match what it sends.
    const html = await vite.transformIndexHtml(
        "/",
        await fs.promises.readFile(path.join(import.meta.dirname, "index.html"), "utf8")
    );
    const inlineScriptHashes = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
        ([, body]) => `'sha256-${createHash("sha256").update(body!).digest("base64")}'`
    );
    return {url, inlineScriptHashes};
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
    let server: DevServer;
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
        server = {url: `${appScheme}://renderer/`, inlineScriptHashes: []};
    } else {
        server = await startDevServer();
    }
    const {url} = server;

    const policy = contentSecurityPolicy(server.inlineScriptHashes);
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({responseHeaders: {...details.responseHeaders, "Content-Security-Policy": [policy]}});
    });

    const dataDir = app.isPackaged
        ? path.join(path.dirname(app.getPath("exe")), "data")
        : path.join(process.cwd(), "target/data");
    const dbPath = stringArg(args.db) ?? path.join(dataDir, "db.sqlite");
    console.log("Database:", dbPath);

    const headless = !!args.headless;
    const win = new BrowserWindow({
        width: 1024,
        height: 768,
        show: false,
        backgroundColor: "#1a1a1a",
        webPreferences: {
            contextIsolation: true,
            // The preload needs Node for node:sqlite; the renderer itself gets none.
            sandbox: false,
            // The build puts the preload next to this file, see vite.main.config.ts.
            preload: path.join(import.meta.dirname, built ? "preload.mjs" : "electron/preload.ts"),
            // The preload opens the database, see preload.ts.
            additionalArguments: [`--db=${dbPath}`],
            // Paints to a bitmap instead of a window, which screenshots and clicks over the devtools protocol still reach.
            offscreen: headless
        }
    });

    if (built) {
        // Remove the File/Edit/View menu and its shortcuts.
        Menu.setApplicationMenu(null);
    } else {
        // Remove the menu but not the shortcuts. Ctrl-shift-I to open the inspector.
        win.setMenuBarVisibility(false);
    }

    // Links open in the system browser, and the window itself only ever shows our page.
    win.webContents.setWindowOpenHandler(({url}) => {
        if (url.startsWith("https://")) {
            void shell.openExternal(url);
        }
        return {action: "deny"};
    });
    // Reloads count as navigation too, and Vite's full-reload fallback in dev needs those to go through.
    win.webContents.on("will-navigate", (event, target) => {
        if (new URL(target).origin !== new URL(url).origin) {
            event.preventDefault();
        }
    });
    // Renderer output shows up in the terminal, so runs without the dev tools open are debuggable too.
    win.webContents.on("console-message", event => console.log(`[renderer ${event.level}]`, event.message));
    win.webContents.on("preload-error", (_event, preloadPath, error) =>
        console.error("Preload failed:", preloadPath, error)
    );
    win.webContents.on("did-fail-load", (_event, code, description, url) =>
        console.error("Load failed:", code, description, url)
    );
    win.webContents.on("did-finish-load", () => console.log("Loaded", win.webContents.getURL()));
    // Shown once the page has painted, so the window does not flash empty first.
    if (!headless) {
        win.once("ready-to-show", () => win.show());
    }

    // The router keeps the route in the hash, see Application.tsx.
    const route = stringArg(args.path);
    await win.loadURL(route ? `${url}#${route}` : url);
});

app.on("window-all-closed", () => app.quit());
