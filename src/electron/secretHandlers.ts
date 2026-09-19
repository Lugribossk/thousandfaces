import {ipcMain, safeStorage} from "electron";

import {SECRET_CHANNELS} from "./api.ts";

/**
 * Whether the OS key store is worth using. Linux falls back to a hardcoded password when no keyring is running, which
 * protects nothing, so secrets are left as they are rather than given the look of being encrypted. Only callable once
 * the app is ready, which every handler here is.
 */
const keyStoreAvailable = (): boolean =>
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text");

export const registerSecretHandlers = () => {
    ipcMain.handle(SECRET_CHANNELS.encrypt, (_event, plaintext: string): string | undefined =>
        keyStoreAvailable() ? safeStorage.encryptString(plaintext).toString("base64") : undefined
    );
    ipcMain.handle(SECRET_CHANNELS.decrypt, (_event, base64: string): string | undefined => {
        try {
            return safeStorage.decryptString(Buffer.from(base64, "base64"));
        } catch {
            // Written by another user or on another machine, whose key this one does not have.
            return undefined;
        }
    });
};
