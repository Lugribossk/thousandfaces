import {createHash} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {format, parseArgs} from "node:util";

import {
    app,
    BrowserWindow,
    dialog,
    ipcMain,
    type IpcMainInvokeEvent,
    Menu,
    net,
    protocol,
    session,
    shell
} from "electron";

import {
    fileChannels,
    type OpenFileOptions,
    type PickedFile,
    type PickSavePathOptions,
    type SaveFileOptions
} from "./electron/fileBridge.ts";
import {type LogFile, openLogFile} from "./electron/logFile.ts";
import {type TitleBarColors, titleBarHeight, windowChannels} from "./electron/windowBridge.ts";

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

// Everything the app writes lives next to the exe when packaged, so an extracted zip is self-containede.
// Chromium's profile, caches and local storage are also saved there instead of the user's AppData.
const dataDir = app.isPackaged
    ? path.join(path.dirname(app.getPath("exe")), "data")
    : path.join(process.cwd(), "target/data");
app.setPath("userData", path.join(dataDir, "chromium"));

// Only the packaged app is locked to a single isntance, dev runs and test scripts start several instances on purpose.
const singleInstance = !app.isPackaged || app.requestSingleInstanceLock();
if (!singleInstance) {
    app.quit();
}

// Opening the log file also checks that the data folder is writable, e.g. not under Program Files.
//
// Logtape only runs in the renderer, where its sink is the console, see logging.ts. Electron sends everything the renderer
// prints to main as "console-message events", and the listener then sends to writeLog. So main sets the time, level and
// process for every line, both its own and the renderer's, and the renderer's formatter leaves those out.
// The levels are filtered in the renderer's logtape config. Main writes whatever arrives, so anything else the renderer
// prints, like an uncaught exception, ends up in the file too.
let logFile: LogFile;
try {
    logFile = openLogFile(path.join(dataDir, "app.log"));
} catch (error) {
    dialog.showErrorBox(
        "Thousand Faces cannot start",
        `The data folder cannot be written to:\n${dataDir}\n\n${format(error)}`
    );
    process.exit(1);
}
type LogLevel = "debug" | "info" | "warning" | "error";

/** Writes a line as `time LEVEL [process] message`, where the renderer's messages start with their logtape category. */
const writeLog = (level: LogLevel, process: "main" | "renderer", message: string) => {
    const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(7)} [${process}] ${message}`;
    if (level === "error" || level === "warning") {
        console.error(line);
    } else {
        console.log(line);
    }
    logFile.write(line);
};
/** Main's own messages, under a category alongside the renderer's app.* ones. */
const log = (level: LogLevel, ...parts: unknown[]) => writeLog(level, "main", `app.main: ${format(...parts)}`);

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
        ([, body = ""]) => `'sha256-${createHash("sha256").update(body).digest("base64")}'`
    );
    return {url, inlineScriptHashes};
};

// The file dialogs and the reading and writing that goes with them, see fileBridge.ts.
const pickFiles = async (event: IpcMainInvokeEvent, options: OpenFileOptions, many: boolean): Promise<PickedFile[]> => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, {
        title: options.title,
        filters: options.filters,
        properties: many ? ["openFile", "multiSelections"] : ["openFile"]
    });
    if (result.canceled) {
        return [];
    }
    return Promise.all(
        result.filePaths.map(async file => ({name: path.basename(file), data: await fs.promises.readFile(file)}))
    );
};
ipcMain.handle(fileChannels.open, async (event, options: OpenFileOptions): Promise<PickedFile | undefined> => {
    const [file] = await pickFiles(event, options, false);
    return file;
});
ipcMain.handle(fileChannels.openMany, (event, options: OpenFileOptions): Promise<PickedFile[]> =>
    pickFiles(event, options, true)
);
const pickSavePath = async (event: IpcMainInvokeEvent, options: PickSavePathOptions): Promise<string | undefined> => {
    const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender)!, {
        title: options.title,
        filters: options.filters,
        defaultPath: options.defaultName
    });
    return result.canceled || !result.filePath ? undefined : result.filePath;
};
ipcMain.handle(fileChannels.save, async (event, options: SaveFileOptions): Promise<boolean> => {
    const filePath = await pickSavePath(event, options);
    if (!filePath) {
        return false;
    }
    await fs.promises.writeFile(filePath, options.data);
    return true;
});
ipcMain.handle(fileChannels.pickSavePath, async (event, options: PickSavePathOptions): Promise<string | undefined> => {
    const filePath = await pickSavePath(event, options);
    if (filePath) {
        await fs.promises.rm(filePath, {force: true});
    }
    return filePath;
});

ipcMain.on(windowChannels.setTitleBarColors, (event, colors: TitleBarColors) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && process.platform !== "darwin") {
        win.setTitleBarOverlay({color: colors.color, symbolColor: colors.symbolColor});
    }
});

void app.whenReady().then(async () => {
    if (!singleInstance) {
        //  app.quit() above does not stop the ready handler from running, so check here too.
        return;
    }
    log(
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
            callback({responseHeaders});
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

    const dbPath = stringArg(args.db) ?? path.join(dataDir, "db.sqlite");
    log("info", "Database:", dbPath);

    const headless = !!args.headless;
    const win = new BrowserWindow({
        width: 1280,
        height: 1024,
        name: "main",
        windowStatePersistence: !headless,
        minWidth: 800,
        minHeight: 600,
        show: false,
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
            // The preload opens the database, see preload.ts.
            additionalArguments: [`--db=${dbPath}`],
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
    // The renderer's logging arrives here, see writeLog for the whole path.
    win.webContents.on("console-message", event => writeLog(event.level, "renderer", event.message));
    win.webContents.on("preload-error", (_event, preloadPath, error) =>
        log("error", "Preload failed:", preloadPath, error)
    );
    win.webContents.on("did-fail-load", (_event, code, description, failedUrl) =>
        log("error", "Load failed:", code, description, failedUrl)
    );
    win.webContents.on("did-finish-load", () => log("info", "Loaded", win.webContents.getURL()));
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
app.on("will-quit", () => log("info", "Quitting"));
