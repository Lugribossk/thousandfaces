import {afterEach, describe, expect, it, vi} from "vitest";

import {apiKeyIsUnreadable, readApiKey, storeApiKey} from "../../src/llm/apiKeys.ts";

/** Stands in for the OS key store the preload exposes, wrapping the string instead of encrypting it. */
const stubSecrets = (available: boolean) => {
    const secrets = {
        encrypt: vi.fn((plaintext: string) => Promise.resolve(available ? `cipher(${plaintext})` : undefined)),
        decrypt: vi.fn((base64: string) => Promise.resolve(/^cipher\((.*)\)$/.exec(base64)?.[1]))
    };
    vi.stubGlobal("window", {secrets});
    return secrets;
};

describe("api keys", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("stores a key through the key store and reads it back", async () => {
        const secrets = stubSecrets(true);

        const stored = await storeApiKey("sk-abcdef");

        expect(stored).toBe("enc:cipher(sk-abcdef)");
        expect(secrets.encrypt).toHaveBeenCalledExactlyOnceWith("sk-abcdef");
        expect(await readApiKey(stored)).toBe("sk-abcdef");
        expect(await apiKeyIsUnreadable(stored)).toBe(false);
    });

    it("stores the key as it is when the machine has no key store", async () => {
        stubSecrets(false);

        const stored = await storeApiKey("sk-abcdef");

        expect(stored).toBe("raw:sk-abcdef");
        expect(await readApiKey(stored)).toBe("sk-abcdef");
        expect(await apiKeyIsUnreadable(stored)).toBe(false);
    });

    it("keeps a key that happens to start with a mark intact", async () => {
        stubSecrets(false);

        expect(await readApiKey(await storeApiKey("enc:not-really"))).toBe("enc:not-really");
    });

    it("reads an unmarked value as a key that has not been stored yet", async () => {
        const secrets = stubSecrets(true);

        // What the setup form tests with before the key is saved.
        expect(await readApiKey("sk-abcdef")).toBe("sk-abcdef");
        expect(secrets.decrypt).not.toHaveBeenCalled();
    });

    it("reports a key encrypted elsewhere as unreadable rather than failing", async () => {
        stubSecrets(true);
        window.secrets.decrypt = vi.fn(() => Promise.resolve(undefined));

        expect(await readApiKey("enc:from-another-machine")).toBeUndefined();
        expect(await apiKeyIsUnreadable("enc:from-another-machine")).toBe(true);
    });

    it("treats no key as nothing to read rather than as unreadable", async () => {
        stubSecrets(true);

        expect(await readApiKey(null)).toBeUndefined();
        expect(await apiKeyIsUnreadable(null)).toBe(false);
    });
});
