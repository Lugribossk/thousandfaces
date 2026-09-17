// The file dialogs, which only the main process can show, together with reading and writing the picked file since the
// renderer has no filesystem. The preload exposes these on window.files and main.ts answers them.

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

export type FileBridge = {
    /** Asks for a file and resolves with its contents, or undefined when cancelled. */
    openFile: (options: OpenFileOptions) => Promise<PickedFile | undefined>;
    /** Asks for any number of files and resolves with their contents, empty when cancelled. */
    openFiles: (options: OpenFileOptions) => Promise<PickedFile[]>;
    /** Asks where to save and writes the data there. Resolves with whether it was saved rather than cancelled. */
    saveFile: (options: SaveFileOptions) => Promise<boolean>;
    /** Asks where to save and resolves with the path, or undefined when cancelled. A file already there is removed, as the dialog has asked about overwriting it. */
    pickSavePath: (options: PickSavePathOptions) => Promise<string | undefined>;
};

export const fileChannels = {
    open: "files:open",
    openMany: "files:openMany",
    save: "files:save",
    pickSavePath: "files:pickSavePath"
};
