import type {Selectable} from "kysely";

import type {DB} from "../db/schema.ts";

import type {SqliteBridge} from "./sqliteWrapper.ts";

// The types and channel names shared by the renderer, the preload and main for each API. Nothing here can import
// Electron or Node since the renderer imports this too.

/** What the preload exposes on window, see preload.ts. */
declare global {
    // oxlint-disable-next-line typescript/consistent-type-definitions
    interface Window {
        sqlite: SqliteBridge;
        files: FileApi;
        appWindow: WindowApi;
        secrets: SecretApi;
        servers: ServerApi;
        logFile: LogFileApi;
    }
}

export type LogLevelSetting = Selectable<DB["setting"]>["logLevel"];

/** Main writes the log file, and only the renderer can read the level setting from the database. */
export type LogFileApi = {
    setLevel: (setting: LogLevelSetting) => void;
};

export const LOG_FILE_CHANNELS = {
    setLevel: "logFile:setLevel"
};

type FileFilter = {
    name: string;
    /** Without the dot, e.g. "png". */
    extensions: string[];
};

export type OpenFileOptions = {
    title: string;
    filters: FileFilter[];
};

export type PickSavePathOptions = OpenFileOptions & {
    /** The name suggested in the dialog. */
    defaultName: string;
};

export type SaveFileOptions = PickSavePathOptions & {
    data: Uint8Array;
};

export type PickedFile = {
    name: string;
    data: Uint8Array;
};

export type FileApi = {
    /** Asks for a file and resolves with its contents, or undefined when cancelled. */
    openFile: (options: OpenFileOptions) => Promise<PickedFile | undefined>;
    /** Asks for any number of files and resolves with their contents, empty when cancelled. */
    openFiles: (options: OpenFileOptions) => Promise<PickedFile[]>;
    /** Asks where to save and writes the data there. Resolves with whether it was saved rather than cancelled. */
    saveFile: (options: SaveFileOptions) => Promise<boolean>;
    /** Asks where to save a copy of the database and writes it there. Resolves with false when cancelled. */
    backUpDatabase: (options: PickSavePathOptions) => Promise<boolean>;
    /** Writes a copy of the database to the backups folder next to it, for before migrations change it. */
    backUpDatabaseBeforeUpdate: () => Promise<void>;
    /** Opens the app's data folder in the system's file manager. */
    openDataFolder: () => Promise<void>;
};

export const FILE_CHANNELS = {
    open: "files:open",
    openMany: "files:openMany",
    save: "files:save",
    backUpDatabase: "files:backUpDatabase",
    backUpDatabaseBeforeUpdate: "files:backUpDatabaseBeforeUpdate",
    openDataFolder: "files:openDataFolder"
};

/**
 * The OS key store, which only main can reach. Used for the API keys in the connection table, see apiKeys.ts for the
 * column's format.
 */
export type SecretApi = {
    /** The ciphertext as base64, or undefined when the OS has no key store worth using. */
    encrypt: (plaintext: string) => Promise<string | undefined>;
    /** The plaintext, or undefined when this user on this machine cannot decrypt what another one wrote. */
    decrypt: (base64: string) => Promise<string | undefined>;
};

export const SECRET_CHANNELS = {
    encrypt: "secrets:encrypt",
    decrypt: "secrets:decrypt"
};

/** The local servers the app can install and run itself, see servers/serverHandlers.ts. */
export type ServerProgram = "llamacpp";

/** What installing would download on this machine. */
export type InstallPlan = {
    version: string;
    /** Like "CUDA 13" or "Vulkan". */
    backend: string;
    bytes: number;
    /** The NVIDIA card the build was picked for, if there is one. */
    gpuName: string | undefined;
    /** From the NVIDIA driver or the installed server, undefined when neither can tell. */
    graphicsMemoryMiB: number | undefined;
};

/** A llama.cpp the user installed, found on the PATH or picked in a dialog. */
export type ExternalServer = {
    /** The llama-server or llama executable, with links and Scoop shims followed to the real file. */
    path: string;
    /** Like 10970, undefined when its --version does not say. */
    build: number | undefined;
    /** Like "CUDA", undefined when it lists no GPU. */
    backend: string | undefined;
    /** Of the largest device it lists. */
    graphicsMemoryMiB: number | undefined;
    /** Where it downloads models and finds the ones it already has, from the user's environment. */
    modelCacheDir: string | undefined;
};

/**
 * What a server runs: `serverPath` is an external server's, undefined for the one the app installed. Main makes the
 * arguments for the model tier itself, so the renderer cannot pass any it likes.
 */
export type ServerRun = {serverPath: string | undefined; tierId: string};

export type ServerState = {
    /** What is in the data folder, undefined when nothing is. */
    installed: {version: string; backend: string} | undefined;
    /** Undefined while no install is running. */
    installing: {step: "download" | "unpack"; doneBytes: number; totalBytes: number} | undefined;
    installError: string | undefined;
    /** Undefined while it is not running. */
    running: ServerRun | undefined;
    /** Why the last start did not even get to run the server, like a missing executable. */
    startError: string | undefined;
    /** How much of the model the running server has downloaded so far, undefined while it downloads nothing. */
    modelDownloadBytes: number | undefined;
    /** The last lines the server printed, newest last. Kept after it exits, since they say why. */
    output: string[];
    /** How the last run ended by itself, undefined while running, before the first run and after a requested stop. */
    exitCode: number | null | undefined;
};

export type ServerApi = {
    plan: (program: ServerProgram) => Promise<InstallPlan>;
    /** Downloads and unpacks the build from the plan, replacing an installed one and stopping it first. */
    install: (program: ServerProgram) => Promise<void>;
    /** Looks for installs on the PATH and in the usual places, apart from the app's own. */
    findExternal: (program: ServerProgram) => Promise<ExternalServer[]>;
    /** Asks for the executable of an install, undefined when cancelled. Rejects a file that is not one. */
    pickExternal: (program: ServerProgram) => Promise<ExternalServer | undefined>;
    /** Starts the server, restarting it when it already runs something else. */
    start: (program: ServerProgram, run: ServerRun) => Promise<void>;
    stop: (program: ServerProgram) => Promise<void>;
    state: (program: ServerProgram) => Promise<ServerState>;
    /** Calls the listener whenever a server's state changes, until the returned function is called. */
    subscribe: (listener: (program: ServerProgram, state: ServerState) => void) => () => void;
};

export const SERVER_CHANNELS = {
    plan: "servers:plan",
    install: "servers:install",
    findExternal: "servers:findExternal",
    pickExternal: "servers:pickExternal",
    start: "servers:start",
    stop: "servers:stop",
    state: "servers:state",
    changed: "servers:changed"
};

// The window's own title bar is hidden and the renderer draws one, see TitleBar.tsx. Windows still paints the minimize,
// maximize and close buttons over it, and only main can recolor those to match the theme.

/** The height of the overlay buttons and thereby of the bar the renderer draws behind them. */
export const titleBarHeight = 36;

export type TitleBarColors = {
    /** Behind the buttons. */
    color: string;
    /** The button glyphs. */
    symbolColor: string;
};

export type WindowApi = {
    version?: string;
    setTitleBarColors: (colors: TitleBarColors) => void;
};

export const WINDOW_CHANNELS = {
    setTitleBarColors: "window:setTitleBarColors"
};
