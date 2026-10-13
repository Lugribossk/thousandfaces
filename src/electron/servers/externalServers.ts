import {execFile} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {promisify} from "node:util";

import {type BrowserWindow, dialog, type OpenDialogOptions} from "electron";

import type {ExternalServer} from "../api.ts";

import {deviceBackends, huggingFaceCacheDir, isLauncher, largestDeviceMiB, parseBuildNumber} from "./llamacppBuilds.ts";

// The llama.cpp installs the user made themselves. Main only starts an executable found here or picked in its own
// dialog, never just any path the renderer sends, so a compromised page cannot run programs of its choosing.

const run = promisify(execFile);

const windows = process.platform === "win32";
const executableNames = windows ? ["llama-server.exe", "llama.exe"] : ["llama-server", "llama"];

/**
 * Folders to look in beyond the PATH. Scoop's shims may be missing from the PATH the app was started with, and apps
 * opened from the macOS Finder get a minimal PATH without Homebrew's or llama.app's folders.
 */
const extraDirs = (): string[] => {
    const home = os.homedir();
    if (windows) {
        return [
            path.join(process.env.SCOOP ?? path.join(home, "scoop"), "shims"),
            path.join(
                process.env.SCOOP_GLOBAL ?? path.join(process.env.ProgramData ?? "C:\\ProgramData", "scoop"),
                "shims"
            ),
            // Where llama.app's installer puts llama.exe.
            path.join(process.env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"), "Microsoft", "WindowsApps")
        ];
    }
    return [path.join(home, ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"];
};

/**
 * A Scoop shim is a small exe that starts the real one, so it is swapped for the path in the .shim file next to it. That
 * path goes through Scoop's `current` folder, which keeps working when Scoop updates llama.cpp. Other links are kept as
 * they are for the same reason, since Homebrew's and winget's point into a folder named after the version.
 */
const unshim = (executable: string): string => {
    try {
        const shim = fs.readFileSync(executable.replace(/\.exe$/i, ".shim"), "utf8");
        return /^path\s*=\s*"?([^"\r\n]+)"?/m.exec(shim)?.[1]?.trim() ?? executable;
    } catch {
        return executable;
    }
};

/** For telling apart two paths to the same file, which Windows compares without case. */
const identity = (executable: string): string => {
    let real = executable;
    try {
        real = fs.realpathSync(executable);
    } catch {
        // A file that cannot be resolved is compared by the path itself.
    }
    return windows ? real.toLowerCase() : real;
};

const isFile = (candidate: string): boolean => {
    try {
        return fs.statSync(candidate).isFile();
    } catch {
        return false;
    }
};

/** Asks the executable what it is, undefined when it does not answer like llama.cpp, e.g. Meta's unrelated `llama`. */
const describe = async (executable: string): Promise<ExternalServer | undefined> => {
    const prefix = isLauncher(executable) ? ["serve"] : [];
    const options = {windowsHide: true, timeout: 30_000, cwd: path.dirname(executable)};
    try {
        const version = await run(executable, [...prefix, "--version"], options);
        const build = parseBuildNumber(`${version.stdout}\n${version.stderr}`);
        if (build === undefined) {
            return undefined;
        }
        const devices = await run(executable, [...prefix, "--list-devices"], options).then(
            ({stdout, stderr}) => `${stdout}\n${stderr}`,
            () => ""
        );
        return {
            path: executable,
            build,
            backend: deviceBackends(devices).join(", ") || undefined,
            graphicsMemoryMiB: largestDeviceMiB(devices),
            modelCacheDir: huggingFaceCacheDir(process.env, os.homedir(), (...parts) => path.join(...parts))
        };
    } catch {
        return undefined;
    }
};

/** Finds and approves the user's own installs, `ownDir` being the app's install, which is not one of them. */
export const createExternalServers = (dataDir: string, ownDir: string) => {
    const pickedFile = path.join(dataDir, "programs", "picked.json");
    const approved = new Set<string>();

    const readPicked = (): string[] => {
        try {
            return JSON.parse(fs.readFileSync(pickedFile, "utf8")) as string[];
        } catch {
            return [];
        }
    };
    for (const picked of readPicked()) {
        approved.add(identity(picked));
    }

    const find = async (): Promise<ExternalServer[]> => {
        const dirs = [...(process.env.PATH ?? "").split(path.delimiter).filter(dir => dir), ...extraDirs()];
        const ownIdentity = identity(ownDir);
        const seenFiles = new Set<string>();
        const seenFolders = new Set<string>();
        const candidates: string[] = [];
        for (const dir of dirs) {
            for (const name of executableNames) {
                const found = path.join(dir, name);
                if (!isFile(found)) {
                    continue;
                }
                const executable = unshim(found);
                const key = identity(executable);
                const folder = identity(path.dirname(executable));
                // llama next to a llama-server is the same install, which the server stands for.
                if (
                    seenFiles.has(key) ||
                    (isLauncher(executable) && seenFolders.has(folder)) ||
                    key.startsWith(ownIdentity)
                ) {
                    continue;
                }
                seenFiles.add(key);
                seenFolders.add(folder);
                candidates.push(executable);
            }
        }
        const described = await Promise.all([...new Set([...candidates, ...readPicked()])].map(describe));
        const servers = described.filter(server => !!server);
        for (const server of servers) {
            approved.add(identity(server.path));
        }
        return servers;
    };

    const pick = async (window: BrowserWindow | null): Promise<ExternalServer | undefined> => {
        const options: OpenDialogOptions = {
            title: "llama-server",
            properties: ["openFile"],
            filters: windows ? [{name: "llama-server, llama", extensions: ["exe"]}] : []
        };
        const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
        const [picked] = result.filePaths;
        if (result.canceled || !picked) {
            return undefined;
        }
        if (!executableNames.includes(path.basename(picked).toLowerCase())) {
            throw new Error(`Pick ${executableNames.join(" or ")} from a llama.cpp install.`);
        }
        const executable = unshim(picked);
        const server = await describe(executable);
        if (!server) {
            throw new Error(`${picked} did not answer like llama.cpp does.`);
        }
        approved.add(identity(executable));
        const picks = readPicked();
        if (!picks.some(existing => identity(existing) === identity(executable))) {
            fs.mkdirSync(path.dirname(pickedFile), {recursive: true});
            fs.writeFileSync(pickedFile, JSON.stringify([...picks, executable], null, 4));
        }
        return server;
    };

    /** Whether main may start the executable, looking again once for one found since the app started. */
    const isApproved = async (executable: string): Promise<boolean> => {
        if (!approved.has(identity(executable))) {
            await find();
        }
        return approved.has(identity(executable));
    };

    return {find, pick, isApproved};
};
