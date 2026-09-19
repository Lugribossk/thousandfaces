/**
 * The connection table's api_key column, which holds a marked value rather than the key itself: "enc:" and base64 when
 * the OS key store encrypted it, "raw:" and the key when the machine has no key store to use.
 */

const encrypted = "enc:";
const plain = "raw:";

/** The value to store in the column. */
export const storeApiKey = async (apiKey: string): Promise<string> => {
    const ciphertext = await window.secrets.encrypt(apiKey);
    return ciphertext === undefined ? plain + apiKey : encrypted + ciphertext;
};

/**
 * The key a stored column value holds, or undefined when there is none and when it was encrypted by another user or on
 * another machine. An unmarked value is a key that has not been stored yet, as the setup form tests one before saving.
 */
export const readApiKey = async (stored: string | null): Promise<string | undefined> => {
    if (stored === null) {
        return undefined;
    }
    if (stored.startsWith(plain)) {
        return stored.slice(plain.length);
    }
    if (!stored.startsWith(encrypted)) {
        return stored;
    }
    return window.secrets.decrypt(stored.slice(encrypted.length));
};

/** Whether the column holds a key that this machine cannot read, which means the user has to enter it again. */
export const apiKeyIsUnreadable = async (stored: string | null): Promise<boolean> =>
    stored !== null && (await readApiKey(stored)) === undefined;
