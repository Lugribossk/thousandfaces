import {execFile} from "node:child_process";
import fs from "node:fs";

import type {Database} from "../db/Database.ts";
import type {DB} from "../db/schema.ts";
import {getLogger} from "../logging.ts";

import {readImageInfo} from "./imageInfo.ts";

const log = getLogger("images");

/**
 * Opens the Windows file picker for an image and resolves with the chosen path, or undefined when cancelled. gpuix has no
 * file dialog, so this runs one through PowerShell, owned by our window so it behaves like a native modal dialog.
 */
export const pickImageFile = (): Promise<string | undefined> => {
    // The owner is a bare IWin32Window around our handle. NativeWindow.AssignHandle would subclass the window, which
    // across processes leaves our window's message handling pointing into PowerShell once it exits, killing the window.
    const script = `
        [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @'
            public class OwnerWindow : System.Windows.Forms.IWin32Window {
                public System.IntPtr Handle { get; private set; }
                public OwnerWindow(System.IntPtr handle) { Handle = handle; }
            }
'@
        $dialog = New-Object System.Windows.Forms.OpenFileDialog
        $dialog.Title = 'Choose an image'
        $dialog.Filter = 'Images (*.png;*.jpg;*.jpeg)|*.png;*.jpg;*.jpeg'
        $owner = New-Object OwnerWindow((Get-Process -Id ${process.pid}).MainWindowHandle)
        if ($dialog.ShowDialog($owner) -eq 'OK') { [Console]::Out.Write($dialog.FileName) }
    `;

    return new Promise((resolve, reject) => {
        // Windows PowerShell rather than pwsh since it is always present, and -Sta since WinForms dialogs need it.
        execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Sta", "-Command", script], (error, stdout) => {
            if (error) {
                reject(error);
                return;
            }
            const path = stdout.trim();
            resolve(path === "" ? undefined : path);
        });
    });
};

/** Reads the image file into a new image row and returns its id. Throws when it is not a PNG or JPEG. */
export const storeImageFile = (db: Database<Pick<DB, "image">>, path: string): string => {
    const data = fs.readFileSync(path);
    const info = readImageInfo(data);
    if (!info) {
        throw new Error("Only PNG and JPEG images are supported.");
    }
    log.debug("Storing {path} as {mimeType} {width}x{height}", {path, ...info});
    return db.run(
        db.query
            .insertInto("image")
            .values({mimeType: info.mimeType, width: info.width, height: info.height, data})
            .returning("id")
    ).id;
};
