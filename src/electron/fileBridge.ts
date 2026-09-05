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

export type SaveFileOptions = OpenFileOptions & {
    /** The name suggested in the dialog. */
    defaultName: string;
    data: Uint8Array;
};

export type PickedFile = {
    name: string;
    data: Uint8Array;
};

export type FileBridge = {
    /** Asks for a file and resolves with its contents, or undefined when cancelled. */
    openFile: (options: OpenFileOptions) => Promise<PickedFile | undefined>;
    /** Asks where to save and writes the data there. Resolves with whether it was saved rather than cancelled. */
    saveFile: (options: SaveFileOptions) => Promise<boolean>;
};

export const fileChannels = {open: "files:open", save: "files:save"};
