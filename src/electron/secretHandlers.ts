import {ipcMain, safeStorage} from "electron";

import {SECRET_CHANNELS} from "./api.ts";

/**
 * Whether the OS key store is worth using. Linux falls back to a hardcoded password when no keyring is running, which
 * protects nothing, so secrets are left as they are rather than given the look of being encrypted. Only callable once
 * the app is ready, which every handler here is.
 */
const keyStoreAvailable = async (): Promise<boolean> =>
    (await safeStorage.isAsyncEncryptionAvailable()) &&
    (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text");

export const registerSecretHandlers = () => {
    ipcMain.handle(SECRET_CHANNELS.encrypt, async (_event, plaintext: string): Promise<string | undefined> => {
        if (!(await keyStoreAvailable())) {
            return undefined;
        }
        const encrypted = await safeStorage.encryptStringAsync(plaintext);
        return encrypted.toString("base64");
    });
    ipcMain.handle(SECRET_CHANNELS.decrypt, async (_event, base64: string): Promise<string | undefined> => {
        try {
            const decrypted = await safeStorage.decryptStringAsync(Buffer.from(base64, "base64"));
            return decrypted.result;
        } catch {
            // Written by another user or on another machine, whose key this one does not have.
            return undefined;
        }
    });
};
