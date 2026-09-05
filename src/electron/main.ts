import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";

import {app, BrowserWindow, net, protocol, session, shell} from "electron";

/**
 * A build puts the renderer's files next to this one, see vite.main.config.ts. Without them this is a dev run straight from
 * the sources, which starts Vite's dev server for the renderer and loads the preload as TypeScript, which Electron's Node
 * strips the types from.
 */
const rendererDir = path.join(import.meta.dirname, "renderer");
const built = fs.existsSync(rendererDir);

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

app.whenReady().then(async () => {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({responseHeaders: {...details.responseHeaders, "Content-Security-Policy": [contentSecurityPolicy]}});
    });

    const dbPath = built
        ? path.join(app.getPath("userData"), "db.sqlite")
        : path.join(import.meta.dirname, "../../target/electron.sqlite");

    const win = new BrowserWindow({
        width: 1024,
        height: 768,
        webPreferences: {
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
    win.webContents.on("did-finish-load", () => console.log("Loaded", win.webContents.getURL()));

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
        await win.loadURL(`${appScheme}://renderer/`);
    } else {
        await win.loadURL(await startDevServer());
    }
});

app.on("window-all-closed", () => app.quit());
