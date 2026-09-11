import type {FileBridge} from "./fileBridge.ts";
import type {SqliteBridge} from "./sqliteBridge.ts";
import type {WindowBridge} from "./windowBridge.ts";

/** What the preload exposes on window, see preload.ts. */
declare global {
    // oxlint-disable-next-line typescript/consistent-type-definitions
    interface Window {
        sqlite: SqliteBridge;
        files: FileBridge;
        appWindow: WindowBridge;
    }
}
