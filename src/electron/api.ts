import type {SqliteApi} from "./sqliteWrapper.ts";

// The types and channel names shared by the renderer, the preload and main for each API. Nothing here can import
// Electron or Node since the renderer imports this too.

/** What the preload exposes on window, see preload.ts. */
declare global {
    // oxlint-disable-next-line typescript/consistent-type-definitions
    interface Window {
        sqlite: SqliteApi;
        files: FileApi;
        appWindow: WindowApi;
        secrets: SecretApi;
    }
}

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
    /** Asks where to save and resolves with the path, or undefined when cancelled. A file already there is removed, as the dialog has asked about overwriting it. */
    pickSavePath: (options: PickSavePathOptions) => Promise<string | undefined>;
    /** Opens the app's data folder in the system's file manager. */
    openDataFolder: () => Promise<void>;
};

export const FILE_CHANNELS = {
    open: "files:open",
    openMany: "files:openMany",
    save: "files:save",
    pickSavePath: "files:pickSavePath",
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
