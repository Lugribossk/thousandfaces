import {type ChildProcess, execFile, spawn} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {promisify} from "node:util";

import {BrowserWindow, ipcMain} from "electron";

import {modelTiers, pageOrigin, serveArgs} from "../../llm/llamacppSetup.ts";
import {type InstallPlan, SERVER_CHANNELS, type ServerProgram, type ServerRun, type ServerState} from "../api.ts";
import type {Logging} from "../mainLogging.ts";

import {download} from "./download.ts";
import {createExternalServers} from "./externalServers.ts";
import {
    huggingFaceCacheDir,
    isLauncher,
    largestDeviceMiB,
    llamacppVersion,
    type NvidiaGpu,
    nvidiaSmiFields,
    parseNvidiaSmi,
    pickLlamacppBuild,
    type ServerBuild
} from "./llamacppBuilds.ts";

// Main installs llama.cpp into the data folder and runs it as a child process, since the renderer has no Node. The
// renderer decides when it runs and with which model tier, see ManagedServerStore.ts. Main starts the executable it
// installed itself or one the user installed, see externalServers.ts. Layout, all under the data folder:
//   programs/llamacpp/   the unpacked release, with install.json saying which build it is
//   programs/picked.json the user's installs picked in the dialog
//   models/llamacpp/     LLAMA_CACHE for the app's install, where it keeps the models it downloads with -hf. The user's
//                        own installs keep their environment and so their own cache.
//   downloads/           archives while they download, removed once unpacked

const run = promisify(execFile);

/** How many lines of the server's output to keep, enough for the error at the end of a failed start. */
const outputLines = 30;

/** How often at most to tell the renderer about new output, since a download progress bar redraws constantly. */
const sendIntervalMs = 250;

/** How long a server gets to exit after being asked before it is killed outright. */
const stopTimeoutMs = 5000;

/** Windows' STATUS_DLL_NOT_FOUND, which the CUDA builds exit with when their runtime libraries are missing. */
const dllNotFound = 0xc0000135;

/** How often to measure the model download, which llama.cpp only shows progress for in a terminal. */
const downloadPollIntervalMs = 1000;

const downloadingSuffix = ".downloadInProgress";

/**
 * The file's size, undefined when it is gone or a folder. Opened to measure it, as Windows only updates the size in the
 * folder listing when a file is closed.
 */
const openFileSize = (file: string): number | undefined => {
    try {
        const fd = fs.openSync(file, "r");
        try {
            const stats = fs.fstatSync(fd);
            return stats.isFile() ? stats.size : undefined;
        } finally {
            fs.closeSync(fd);
        }
    } catch {
        return undefined;
    }
};

/**
 * Reports how much llama.cpp has downloaded into the cache, undefined when it downloads nothing, and returns what stops
 * watching. Only files it creates or writes after the watch starts count, so a download an earlier run abandoned and
 * llama.cpp left behind does not. Counts the files it already finished in the same folder, since it downloads the
 * model and its vision encoder side by side. The files are only measured while one of them is still downloading.
 */
const watchModelDownload = (cacheDir: string, report: (bytes: number | undefined) => void): (() => void) => {
    const written = new Set<string>();
    let timer: ReturnType<typeof setInterval> | undefined;
    const measure = () => {
        const sizes = new Map<string, number>();
        for (const file of written) {
            const size = openFileSize(file);
            // A finished download is renamed, and the watch reports the new name.
            if (size === undefined) {
                written.delete(file);
            } else {
                sizes.set(file, size);
            }
        }
        const folders = new Set(
            [...sizes.keys()].filter(file => file.endsWith(downloadingSuffix)).map(file => path.dirname(file))
        );
        if (folders.size === 0) {
            clearInterval(timer);
            timer = undefined;
            report(undefined);
            return;
        }
        let total = 0;
        for (const [file, size] of sizes) {
            if (folders.has(path.dirname(file))) {
                total += size;
            }
        }
        report(total);
    };

    let watcher: fs.FSWatcher;
    try {
        fs.mkdirSync(cacheDir, {recursive: true});
        watcher = fs.watch(cacheDir, {recursive: true}, (_event, name) => {
            if (!name) {
                return;
            }
            written.add(path.join(cacheDir, name));
            if (name.endsWith(downloadingSuffix)) {
                timer ??= setInterval(measure, downloadPollIntervalMs);
            }
        });
    } catch {
        return () => undefined;
    }
    const close = () => {
        watcher.close();
        clearInterval(timer);
    };
    watcher.on("error", close);
    return close;
};

type Installed = {version: string; build: string; backend: string};

type Server = {
    state: ServerState;
    child: ChildProcess | undefined;
    /** Whether the child is exiting because it was asked to, which is not worth an exit code in the state. */
    stopping: boolean;
    /** The start of a line that has not ended yet. */
    partialLine: string;
    /** Whether the last kept line ended in a lone carriage return, so the next one draws over it. */
    redrawLast: boolean;
    sendTimer: ReturnType<typeof setTimeout> | undefined;
    /** Starts and stops run one after another, so two quick starts do not spawn two servers. */
    queue: Promise<unknown>;
};

const executableName = process.platform === "win32" ? "llama-server.exe" : "llama-server";

/**
 * Registers the handlers and returns what stops every server, for when the app quits. Nothing outlives the app: a
 * server left running would hold on to gigabytes of graphics memory.
 */
export const registerServerHandlers = (dataDir: string, logging: Logging): (() => void) => {
    const programDir = (program: ServerProgram) => path.join(dataDir, "programs", program);
    const modelsDir = (program: ServerProgram) => path.join(dataDir, "models", program);
    const downloadsDir = path.join(dataDir, "downloads");
    const executable = (program: ServerProgram) => path.join(programDir(program), executableName);
    // llama.cpp is the only program so far.
    const external = createExternalServers(dataDir, programDir("llamacpp"));

    const readInstalled = (program: ServerProgram): Installed | undefined => {
        try {
            const installed = JSON.parse(
                fs.readFileSync(path.join(programDir(program), "install.json"), "utf8")
            ) as Installed;
            return fs.existsSync(executable(program)) ? installed : undefined;
        } catch {
            return undefined;
        }
    };

    const servers: Record<ServerProgram, Server> = {
        llamacpp: {
            state: {
                installed: undefined,
                installing: undefined,
                installError: undefined,
                running: undefined,
                startError: undefined,
                modelDownloadBytes: undefined,
                output: [],
                exitCode: undefined
            },
            child: undefined,
            stopping: false,
            partialLine: "",
            redrawLast: false,
            sendTimer: undefined,
            queue: Promise.resolve()
        }
    };
    const serially = <T>(program: ServerProgram, operation: () => Promise<T>): Promise<T> => {
        const server = servers[program];
        const result = server.queue.then(operation);
        server.queue = result.catch(() => undefined);
        return result;
    };
    for (const program of Object.keys(servers) as ServerProgram[]) {
        const installed = readInstalled(program);
        servers[program].state.installed = installed && {version: installed.version, backend: installed.backend};
    }

    const send = (program: ServerProgram) => {
        const server = servers[program];
        clearTimeout(server.sendTimer);
        server.sendTimer = undefined;
        for (const window of BrowserWindow.getAllWindows()) {
            window.webContents.send(SERVER_CHANNELS.changed, program, server.state);
        }
    };
    const sendSoon = (program: ServerProgram) => {
        const server = servers[program];
        server.sendTimer ??= setTimeout(() => send(program), sendIntervalMs);
    };
    const update = (program: ServerProgram, changes: Partial<ServerState>, soon = false) => {
        const server = servers[program];
        server.state = {...server.state, ...changes};
        if (soon) {
            sendSoon(program);
        } else {
            send(program);
        }
    };

    /**
     * Adds output to the kept lines. A carriage return without a newline redraws the line, which is how progress bars
     * print, so only the latest drawing of it is kept.
     */
    const addOutput = (program: ServerProgram, text: string) => {
        const server = servers[program];
        const pieces = (server.partialLine + text).split(/(\r\n|\n|\r)/);
        server.partialLine = pieces.pop() ?? "";
        const lines = [...server.state.output];
        for (let index = 0; index < pieces.length; index += 2) {
            const line = pieces[index]!;
            const separator = pieces[index + 1];
            if (line.trim() !== "") {
                if (server.redrawLast) {
                    lines.pop();
                }
                lines.push(line);
                server.redrawLast = separator === "\r";
            } else if (separator !== "\r") {
                server.redrawLast = false;
            }
        }
        update(program, {output: lines.slice(-outputLines)}, true);
    };

    const nvidiaGpus = async (): Promise<NvidiaGpu[]> => {
        // nvidia-smi comes with the driver, so it being missing means there is no NVIDIA card to use.
        for (const fields of [nvidiaSmiFields, nvidiaSmiFields.slice(0, -1)]) {
            try {
                const {stdout} = await run(
                    "nvidia-smi",
                    [`--query-gpu=${fields.join(",")}`, "--format=csv,noheader,nounits"],
                    {windowsHide: true, timeout: 10_000}
                );
                return parseNvidiaSmi(stdout);
            } catch {
                // Tried again without the compute capability, which older drivers do not know.
            }
        }
        return [];
    };

    const pickBuild = async (): Promise<{build: ServerBuild; gpus: NvidiaGpu[]}> => {
        const gpus = await nvidiaGpus();
        const build = pickLlamacppBuild(process.platform, process.arch, gpus);
        if (!build) {
            throw new Error(`There is no llama.cpp build for ${process.platform} on ${process.arch}.`);
        }
        return {build, gpus};
    };

    /** Asks the installed server what devices it sees, which also covers the cards nvidia-smi does not know. */
    const installedDeviceMiB = async (program: ServerProgram): Promise<number | undefined> => {
        if (!readInstalled(program)) {
            return undefined;
        }
        try {
            const {stdout, stderr} = await run(executable(program), ["--list-devices"], {
                windowsHide: true,
                timeout: 30_000
            });
            return largestDeviceMiB(`${stdout}\n${stderr}`);
        } catch {
            return undefined;
        }
    };

    const plan = async (program: ServerProgram): Promise<InstallPlan> => {
        const {build, gpus} = await pickBuild();
        const [gpu] = gpus.toSorted((a, b) => b.memoryMiB - a.memoryMiB);
        return {
            version: llamacppVersion,
            backend: build.backend,
            bytes: build.files.reduce((sum, file) => sum + file.bytes, 0),
            gpuName: gpu?.name,
            graphicsMemoryMiB: gpu?.memoryMiB ?? (await installedDeviceMiB(program))
        };
    };

    const unpack = async (archive: string, targetDir: string) => {
        // Windows' own tar, which reads zip files too. A Git for Windows tar earlier on the PATH does not.
        const tar =
            process.platform === "win32"
                ? path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe")
                : "tar";
        // The zips have their files at the top, the tarballs in a folder named after the archive.
        const args = archive.endsWith(".zip")
            ? ["-xf", archive, "-C", targetDir]
            : ["-xzf", archive, "-C", targetDir, "--strip-components=1"];
        await run(tar, args, {windowsHide: true});
    };

    const install = async (program: ServerProgram): Promise<void> => {
        const server = servers[program];
        if (server.state.installing) {
            throw new Error("The install is already running.");
        }
        const {build} = await pickBuild();
        const totalBytes = build.files.reduce((sum, file) => sum + file.bytes, 0);
        update(program, {installing: {step: "download", doneBytes: 0, totalBytes}, installError: undefined});
        logging.log("info", `Installing llama.cpp ${llamacppVersion} ${build.id}`);
        const started = Date.now();
        try {
            fs.mkdirSync(downloadsDir, {recursive: true});
            let finishedBytes = 0;
            const archives: string[] = [];
            for (const file of build.files) {
                const archive = path.join(downloadsDir, file.name);
                if (!fs.existsSync(archive)) {
                    await download(file, archive, doneBytes =>
                        update(
                            program,
                            {installing: {step: "download", doneBytes: finishedBytes + doneBytes, totalBytes}},
                            true
                        )
                    );
                }
                finishedBytes += file.bytes;
                archives.push(archive);
            }

            update(program, {installing: {step: "unpack", doneBytes: totalBytes, totalBytes}});
            // Unpacked next to the old install and swapped in at the end, so a failure leaves the old one working.
            const staging = `${programDir(program)}.new`;
            fs.rmSync(staging, {recursive: true, force: true});
            fs.mkdirSync(staging, {recursive: true});
            for (const archive of archives) {
                await unpack(archive, staging);
            }
            if (!fs.existsSync(path.join(staging, executableName))) {
                throw new Error(`The llama.cpp download has no ${executableName}.`);
            }
            const installed: Installed = {version: llamacppVersion, build: build.id, backend: build.backend};
            fs.writeFileSync(path.join(staging, "install.json"), JSON.stringify(installed, null, 4));

            // A running server keeps its files locked on Windows.
            await stop(program);
            fs.rmSync(programDir(program), {recursive: true, force: true});
            fs.renameSync(staging, programDir(program));
            for (const archive of archives) {
                fs.rmSync(archive, {force: true});
            }
            logging.log("info", `Installed llama.cpp ${build.id} in ${Date.now() - started} ms`);
            update(program, {installing: undefined, installed: {version: installed.version, backend: build.backend}});
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            logging.log("error", "Installing llama.cpp failed:", message);
            update(program, {installing: undefined, installError: message});
            throw error;
        }
    };

    const stop = async (program: ServerProgram): Promise<void> => {
        const server = servers[program];
        const {child} = server;
        if (child?.exitCode !== null || child.signalCode !== null) {
            return;
        }
        const exited = new Promise<void>(resolve => child.once("exit", () => resolve()));
        server.stopping = true;
        child.kill();
        const timer = setTimeout(() => child.kill("SIGKILL"), stopTimeoutMs);
        await exited;
        clearTimeout(timer);
    };

    /** Why the run cannot start, undefined when it can. */
    const startProblem = async (
        program: ServerProgram,
        {serverPath, tierId}: ServerRun
    ): Promise<string | undefined> => {
        if (!modelTiers.some(tier => tier.id === tierId)) {
            return "There is no such model size.";
        }
        if (!serverPath) {
            return readInstalled(program) ? undefined : "llama.cpp is not installed.";
        }
        if (!fs.existsSync(serverPath)) {
            return `There is no llama.cpp at ${serverPath} any more.`;
        }
        if (!(await external.isApproved(serverPath))) {
            return "The app only starts a llama.cpp it found on this computer or that was picked for it.";
        }
        return undefined;
    };

    const start = async (program: ServerProgram, serverRun: ServerRun, appOrigin: string): Promise<void> => {
        const server = servers[program];
        const {serverPath, tierId} = serverRun;
        const problem = await startProblem(program, serverRun);
        if (problem) {
            await stop(program);
            update(program, {startError: problem});
            throw new Error(problem);
        }
        const args = serveArgs(
            modelTiers.find(tier => tier.id === tierId)!,
            appOrigin
        );
        if (server.child && JSON.stringify(server.state.running) === JSON.stringify(serverRun)) {
            return;
        }
        await stop(program);

        const file = serverPath ?? executable(program);
        const cacheDir = serverPath
            ? huggingFaceCacheDir(process.env, os.homedir(), (...parts) => path.join(...parts))
            : modelsDir(program);
        if (!serverPath) {
            fs.mkdirSync(modelsDir(program), {recursive: true});
        }
        const stopWatching = cacheDir
            ? watchModelDownload(cacheDir, modelDownloadBytes => {
                  if (modelDownloadBytes !== server.state.modelDownloadBytes) {
                      update(program, {modelDownloadBytes}, true);
                  }
              })
            : () => undefined;
        const child = spawn(file, serverPath && isLauncher(serverPath) ? ["serve", ...args] : args, {
            cwd: path.dirname(file),
            env: serverPath ? process.env : {...process.env, LLAMA_CACHE: modelsDir(program)},
            windowsHide: true,
            stdio: ["ignore", "pipe", "pipe"]
        });
        server.child = child;
        server.stopping = false;
        server.partialLine = "";
        server.redrawLast = false;
        const started = Date.now();
        logging.log("info", `Started llama.cpp${serverPath ? " installed by the user" : ""}, process ${child.pid}`);
        update(program, {
            running: serverRun,
            startError: undefined,
            modelDownloadBytes: undefined,
            output: [],
            exitCode: undefined
        });

        let ended = false;
        const end = (code: number | null, signal: NodeJS.Signals | null) => {
            if (ended) {
                return;
            }
            ended = true;
            stopWatching();
            if (server.child === child) {
                server.child = undefined;
            }
            if (process.platform === "win32" && code === dllNotFound) {
                addOutput(program, "\nWindows could not find a library that llama.cpp needs.\n");
            }
            const seconds = Math.round((Date.now() - started) / 1000);
            logging.log("info", `llama.cpp exited after ${seconds} s with`, code ?? signal);
            update(program, {
                running: undefined,
                modelDownloadBytes: undefined,
                exitCode: server.stopping ? undefined : code
            });
        };

        child.stdout.setEncoding("utf8").on("data", (text: string) => addOutput(program, text));
        child.stderr.setEncoding("utf8").on("data", (text: string) => addOutput(program, text));
        child.on("error", error => {
            logging.log("error", "llama.cpp could not be started:", error.message);
            addOutput(program, `\n${error.message}\n`);
            // A program that could not be run at all gets no exit event.
            if (child.pid === undefined) {
                end(null, null);
            }
        });
        child.on("exit", end);
    };

    ipcMain.handle(SERVER_CHANNELS.plan, (_event, program: ServerProgram) => plan(program));
    // Serial too, since it stops the server and swaps the files it runs from.
    ipcMain.handle(SERVER_CHANNELS.install, (_event, program: ServerProgram) =>
        serially(program, () => install(program))
    );
    ipcMain.handle(SERVER_CHANNELS.findExternal, () => external.find());
    ipcMain.handle(SERVER_CHANNELS.pickExternal, event => external.pick(BrowserWindow.fromWebContents(event.sender)));
    ipcMain.handle(SERVER_CHANNELS.start, (event, program: ServerProgram, serverRun: ServerRun) =>
        // The server only answers the page that asked for it.
        serially(program, () => start(program, serverRun, pageOrigin(event.sender.getURL())))
    );
    ipcMain.handle(SERVER_CHANNELS.stop, (_event, program: ServerProgram) => serially(program, () => stop(program)));
    ipcMain.handle(SERVER_CHANNELS.state, (_event, program: ServerProgram) => servers[program].state);

    return () => {
        for (const server of Object.values(servers)) {
            server.child?.kill();
        }
    };
};
