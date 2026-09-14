// What the renderer lacks for working with bytes, which has no Buffer or zlib. Text goes through TextEncoder and
// TextDecoder directly.

import {sumBy} from "es-toolkit";

// Chunked since spreading a whole file into String.fromCharCode would overflow the stack.
const chunkSize = 8192;

/** Base64 of the bytes, until Uint8Array.prototype.toBase64 is available in Node as well as Chromium. */
export const toBase64 = (bytes: Uint8Array): string => {
    let binary = "";
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
};

export const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), char => char.charCodeAt(0));

export const concatBytes = (parts: Uint8Array[]): Uint8Array => {
    const result = new Uint8Array(sumBy(parts, part => part.length));
    let offset = 0;
    for (const part of parts) {
        result.set(part, offset);
        offset += part.length;
    }
    return result;
};

const crcTable = Uint32Array.from({length: 256}, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    return c >>> 0;
});

/** The CRC-32 as PNG chunks use it. */
export const crc32 = (bytes: Uint8Array): number => {
    let crc = 0xffffffff;
    for (const byte of bytes) {
        crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
};
