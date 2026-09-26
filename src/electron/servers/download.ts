import {createHash, type Hash} from "node:crypto";
import fs from "node:fs";

import {net} from "electron";

import type {ReleaseFile} from "./llamacppBuilds.ts";

/** Feeds what is already in the file into the hash, so a resumed download is checked as a whole. */
const hashExisting = async (hash: Hash, file: string): Promise<void> => {
    for await (const chunk of fs.createReadStream(file)) {
        hash.update(chunk as Buffer);
    }
};

/**
 * Downloads the file to target, checking its size and hash. Goes through a .part file that a later attempt continues
 * from, since these are hundreds of megabytes. Calls onBytes with the total so far as it goes.
 */
export const download = async (
    release: ReleaseFile,
    target: string,
    onBytes: (doneBytes: number) => void
): Promise<void> => {
    const part = `${target}.part`;
    const hash = createHash("sha256");
    let doneBytes = fs.existsSync(part) ? fs.statSync(part).size : 0;
    if (doneBytes > release.bytes) {
        fs.rmSync(part);
        doneBytes = 0;
    }

    if (doneBytes < release.bytes) {
        // Through Chromium's network stack rather than Node's, so the system's proxy settings apply.
        const response = await net.fetch(release.url, {
            headers: doneBytes > 0 ? {Range: `bytes=${doneBytes}-`} : {}
        });
        if (!response.ok || !response.body) {
            throw new Error(`Downloading ${release.name} failed with HTTP ${response.status}.`);
        }
        // A server that ignores the range sends the whole file again.
        const resumed = response.status === 206;
        if (resumed) {
            await hashExisting(hash, part);
        } else {
            doneBytes = 0;
        }
        const handle = await fs.promises.open(part, resumed ? "a" : "w");
        try {
            for await (const chunk of response.body) {
                await handle.write(chunk);
                hash.update(chunk);
                doneBytes += chunk.byteLength;
                onBytes(doneBytes);
            }
        } finally {
            await handle.close();
        }
    } else {
        await hashExisting(hash, part);
        onBytes(doneBytes);
    }

    const sha256 = hash.digest("hex");
    if (doneBytes !== release.bytes || sha256 !== release.sha256) {
        fs.rmSync(part, {force: true});
        throw new Error(`The download of ${release.name} is damaged. Try again.`);
    }
    fs.renameSync(part, target);
};
