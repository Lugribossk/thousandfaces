import {createHash} from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {format, parseArgs} from "node:util";

import {app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session, shell} from "electron";

import {LOG_FILE_CHANNELS, type LogLevelSetting, titleBarHeight} from "./electron/api.ts";
import {registerFileHandlers} from "./electron/fileHandlers.ts";
import {type Logging, openLogging} from "./electron/mainLogging.ts";
import {registerSecretHandlers} from "./electron/secretHandlers.ts";
import {registerServerHandlers} from "./electron/servers/serverHandlers.ts";
import {registerWindowHandlers} from "./electron/windowHandlers.ts";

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

// Everything the app writes lives next to the exe when packaged, so an extracted zip is self-contained.
// Chromium's profile, caches and local storage are also saved there instead of the user's AppData.
const dataDir = app.isPackaged
    ? path.join(path.dirname(app.getPath("exe")), "data")
    : path.join(process.cwd(), "target/data");
app.setPath("userData", path.join(dataDir, "chromium"));
const dbPath = stringArg(args.db) ?? path.join(dataDir, "db.sqlite");

// Only the packaged app is locked to a single instance, dev runs and test scripts start several instances on purpose.
const singleInstance = !app.isPackaged || app.requestSingleInstanceLock();
if (!singleInstance) {
    app.quit();
}

// Opening the log file also checks that the data folder is writable, e.g. not under Program Files.
let logging: Logging;
try {
    logging = openLogging(path.join(dataDir, "app.log"), os.homedir());
} catch (error) {
    dialog.showErrorBox(
        "Thousand Faces cannot start",
        `The data folder cannot be written to:\n${dataDir}\n\n${format(error)}`
    );
    process.exit(1);
}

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
        "form-action 'none'",
        "require-trusted-types-for 'script'",
        "trusted-types 'none'"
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
        ([, body = ""]) => `'sha256-${createHash("sha256").update(body).digest("base64")}'`
    );
    return {url, inlineScriptHashes};
};

ipcMain.on(LOG_FILE_CHANNELS.setLevel, (_event, setting: LogLevelSetting) => logging.setLevel(setting));
registerFileHandlers(dataDir, dbPath);
registerWindowHandlers();
registerSecretHandlers();
const stopServers = registerServerHandlers(dataDir, logging);

void app.whenReady().then(async () => {
    if (!singleInstance) {
        //  app.quit() above does not stop the ready handler from running, so check here too.
        return;
    }
    logging.log(
        "info",
        // Name and version come from Electron's own package in dev, so they are only useful when packaged.
        `Starting application ${app.isPackaged ? app.getVersion() : "from sources"} on Electron ${process.versions.electron}, data in ${dataDir}`
    );
    let server: DevServer;
    if (built) {
        protocol.handle(appScheme, request => {
            const {pathname} = new URL(request.url);
            const file = path.join(rendererDir, pathname === "/" ? "index.html" : pathname);
            // Only files under the renderer folder, in case of a path with .. in it.
            if (!path.resolve(file).startsWith(rendererDir + path.sep)) {
                return new Response("Not found", {status: 404});
            }
            return net.fetch(pathToFileURL(file).toString());
        });
        server = {url: `${appScheme}://renderer/`, inlineScriptHashes: []};
    } else {
        server = await startDevServer();
    }

    const policy = contentSecurityPolicy(server.inlineScriptHashes);
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        const responseHeaders: Record<string, string[]> = {
            ...details.responseHeaders,
            "Content-Security-Policy": [policy]
        };
        if (details.url.startsWith(server.url)) {
            // Cross-origin isolation, for SharedArrayBuffer and precise timers.
            callback({
                responseHeaders: {
                    ...responseHeaders,
                    "Cross-Origin-Opener-Policy": ["same-origin"],
                    "Cross-Origin-Embedder-Policy": ["require-corp"]
                }
            });
            return;
        }
        // The renderer talks to the LLM providers directly, and some of them, like OpenCode, answer without CORS headers,
        // which Chromium then refuses to hand over. Granting every origin here is fine since the renderer only ever runs
        // our own code, see the policy above. Any headers the server did send are replaced, as duplicates would not
        // count.
        for (const name of Object.keys(responseHeaders)) {
            if (name.toLowerCase().startsWith("access-control-")) {
                delete responseHeaders[name];
            }
        }
        callback({
            responseHeaders: {
                ...responseHeaders,
                // The wildcard rather than our origin because Node gives the app: scheme the origin "null", which
                // Chromium would not match against the Origin: app://renderer it sends.
                "Access-Control-Allow-Origin": ["*"],
                "Access-Control-Allow-Methods": ["GET, POST, OPTIONS"],
                // The wildcard leaves out Authorization by design, so that one is listed.
                "Access-Control-Allow-Headers": ["Authorization, *"]
            },
            // Servers without CORS support tend to reject the preflight request outright, which must succeed.
            statusLine: details.method === "OPTIONS" ? "HTTP/1.1 204 No Content" : details.statusLine
        });
    });

    // Electron grants every permission unless told otherwise, like the camera, notifications or USB devices.
    const allowedPermissions = new Set(["clipboard-sanitized-write"]);
    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
        const allowed = allowedPermissions.has(permission);
        if (!allowed) {
            logging.log("info", "Denied permission:", permission);
        }
        callback(allowed);
    });
    session.defaultSession.setPermissionCheckHandler((_webContents, permission) => allowedPermissions.has(permission));

    logging.log("info", "Database:", dbPath);

    const headless = !!args.headless;
    const win = new BrowserWindow({
        width: 1280,
        height: 1024,
        name: "main",
        windowStatePersistence: !headless,
        minWidth: 800,
        minHeight: 600,
        show: false,
        // The packaged app uses the icon from the exe.
        icon: built ? undefined : path.join(import.meta.dirname, "../assets/icon/icon.png"),
        backgroundColor: "#1a1a1a",
        // No native title bar; the renderer draws its own drag strip and the system paints just the window buttons over
        // it, see TitleBar.tsx. The colors here only show until the renderer sends the theme's.
        titleBarStyle: "hidden",
        titleBarOverlay: {color: "#1a1a1a", symbolColor: "#ffffff", height: titleBarHeight},
        webPreferences: {
            // nodeIntegration defaults to false and contextIsolation to true.
            // But we need to disable sandboxing so that the preload script can access node:sqlite.
            sandbox: false,
            // The build puts the preload next to this file, see vite.main.config.ts.
            preload: path.join(import.meta.dirname, built ? "preload.mjs" : "electron/preload.ts"),
            // The preload opens the database and passes the version to the renderer, see preload.ts.
            additionalArguments: [
                `--db=${dbPath}`,
                `--page=${server.url}`,
                ...(app.isPackaged ? [`--version=${app.getVersion()}`] : [])
            ],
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

    // Links open in the system browser, and the app window itself only ever shows our page.
    win.webContents.setWindowOpenHandler(({url: link}) => {
        if (link.startsWith("https://")) {
            void shell.openExternal(link);
        }
        return {action: "deny"};
    });
    // Reloads count as navigation too, and Vite's full-reload fallback in dev needs those to go through.
    win.webContents.on("will-navigate", (event, target) => {
        // A prefix rather than URL.origin, which is "null" for the app: scheme and so for any other non-special scheme.
        if (!target.startsWith(server.url)) {
            event.preventDefault();
        }
    });
    // The renderer's logging arrives here, see mainLogging.ts for the whole path.
    win.webContents.on("console-message", event => logging.writeLine(event.level, "renderer", event.message));
    win.webContents.on("preload-error", (_event, preloadPath, error) =>
        logging.log("error", "Preload failed:", preloadPath, error)
    );
    win.webContents.on("did-fail-load", (_event, code, description, failedUrl) =>
        logging.log("error", "Load failed:", code, description, failedUrl)
    );
    win.webContents.on("did-finish-load", () => logging.log("info", "Loaded", win.webContents.getURL()));
    app.on("second-instance", () => {
        if (win.isMinimized()) {
            win.restore();
        }
        win.focus();
    });
    // Shown once the page has painted, so the window does not flash empty first.
    if (!headless) {
        win.once("ready-to-show", () => win.show());
    }

    // The router keeps the route in the hash, see Application.tsx.
    const route = stringArg(args.path);
    await win.loadURL(route ? `${server.url}#${route}` : server.url);
});

app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => {
    logging.log("info", "Quitting");
    stopServers();
    logging.writePending();
});
