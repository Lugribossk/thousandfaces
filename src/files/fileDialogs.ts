import {execFile} from "node:child_process";

export type FileDialogOptions = {
    title: string;
    /** A WinForms filter, e.g. "Images (*.png;*.jpg)|*.png;*.jpg". */
    filter: string;
    /** The name suggested in a save dialog. */
    fileName?: string;
};

/** Opens the Windows file picker and resolves with the chosen path, or undefined when cancelled. */
export const openFileDialog = (options: FileDialogOptions): Promise<string | undefined> =>
    showDialog("OpenFileDialog", options);

/** Asks where to save a file and resolves with the chosen path, or undefined when cancelled. */
export const saveFileDialog = (options: FileDialogOptions): Promise<string | undefined> =>
    showDialog("SaveFileDialog", options);

/**
 * gpuix has no file dialogs, so this runs a WinForms one through PowerShell, owned by our window so it behaves like a
 * native modal dialog.
 */
const showDialog = (
    kind: "OpenFileDialog" | "SaveFileDialog",
    {title, filter, fileName = ""}: FileDialogOptions
): Promise<string | undefined> => {
    // The owner is a bare IWin32Window around our handle. NativeWindow.AssignHandle would subclass the window, which
    // across processes leaves our window's message handling pointing into PowerShell once it exits, killing the window.
    // Windows PowerShell runs on .NET Framework, whose WinForms is not DPI aware until the process declares it, so the
    // dialog would be scaled up blurry on high DPI screens without the SetProcessDpiAwareness call (2 = per monitor).
    const script = `
        [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @'
            using System.Runtime.InteropServices;
            public class OwnerWindow : System.Windows.Forms.IWin32Window {
                public System.IntPtr Handle { get; private set; }
                public OwnerWindow(System.IntPtr handle) { Handle = handle; }
                [DllImport("shcore.dll")] public static extern int SetProcessDpiAwareness(int value);
            }
'@
        [OwnerWindow]::SetProcessDpiAwareness(2) | Out-Null
        [System.Windows.Forms.Application]::EnableVisualStyles()
        $dialog = New-Object System.Windows.Forms.${kind}
        $dialog.Title = '${quote(title)}'
        $dialog.Filter = '${quote(filter)}'
        $dialog.FileName = '${quote(fileName)}'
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

/** Escapes for a single-quoted PowerShell string, where only the quote itself is special. */
const quote = (value: string): string => value.replaceAll("'", "''");
