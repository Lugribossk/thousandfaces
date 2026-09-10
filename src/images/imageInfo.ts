type ImageInfo = {
    mimeType: "image/png" | "image/jpeg" | "image/webp";
    width: number;
    height: number;
    /** PNG tEXt chunks by keyword, which is where Tavern character cards keep their data. Empty for the other formats. */
    text: Record<string, string>;
};

const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const latin1 = (bytes: Uint8Array): string => new TextDecoder("latin1").decode(bytes);

/** Reads the dimensions and metadata out of the headers of a PNG, JPEG or WebP file. Undefined when it is none of them. */
export const readImageInfo = (bytes: Uint8Array): ImageInfo | undefined => {
    if (pngSignature.every((byte, index) => bytes[index] === byte)) {
        return readPng(bytes);
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
        return readJpeg(bytes);
    }
    if (bytes.length >= 25 && latin1(bytes.subarray(0, 4)) === "RIFF" && latin1(bytes.subarray(8, 12)) === "WEBP") {
        return readWebp(bytes);
    }
    return undefined;
};

const readPng = (bytes: Uint8Array): ImageInfo | undefined => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let width: number | undefined;
    let height: number | undefined;
    const text: Record<string, string> = {};

    // Chunks are length, type, data and CRC, from right after the signature until IEND.
    let offset = pngSignature.length;
    while (offset + 8 <= bytes.length) {
        const length = view.getUint32(offset);
        const type = latin1(bytes.subarray(offset + 4, offset + 8));
        const data = bytes.subarray(offset + 8, offset + 8 + length);
        if (type === "IHDR" && length >= 8) {
            width = view.getUint32(offset + 8);
            height = view.getUint32(offset + 12);
        } else if (type === "tEXt") {
            const separator = data.indexOf(0);
            if (separator > 0) {
                text[latin1(data.subarray(0, separator))] = latin1(data.subarray(separator + 1));
            }
        } else if (type === "IEND") {
            break;
        }
        offset += 12 + length;
    }

    return width === undefined || height === undefined ? undefined : {mimeType: "image/png", width, height, text};
};

const readJpeg = (bytes: Uint8Array): ImageInfo | undefined => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Segments are a 0xFF marker byte pair followed by a length that includes itself, until a start-of-frame segment
    // carries the dimensions.
    let offset = 2;
    while (offset + 4 <= bytes.length) {
        if (bytes[offset] !== 0xff) {
            return undefined;
        }
        const marker = bytes[offset + 1]!;
        if (marker === 0xff) {
            offset += 1;
            continue;
        }
        const standalone = marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8);
        if (standalone) {
            offset += 2;
            continue;
        }
        const length = view.getUint16(offset + 2);
        const startOfFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
        if (startOfFrame && offset + 9 <= bytes.length) {
            return {
                mimeType: "image/jpeg",
                height: view.getUint16(offset + 5),
                width: view.getUint16(offset + 7),
                text: {}
            };
        }
        offset += 2 + length;
    }
    return undefined;
};

/**
 * The first chunk after the RIFF header says which of the three WebP layouts the file uses: extended files carry the
 * canvas size as 24-bit values, lossless ones pack two 14-bit values after a signature byte, and lossy ones put them
 * after the VP8 frame tag and start code.
 */
const readWebp = (bytes: Uint8Array): ImageInfo | undefined => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const uint24 = (offset: number) => bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16);
    const chunk = latin1(bytes.subarray(12, 16));
    let width: number;
    let height: number;
    if (chunk === "VP8X" && bytes.length >= 30) {
        width = uint24(24) + 1;
        height = uint24(27) + 1;
    } else if (chunk === "VP8L" && bytes[20] === 0x2f) {
        const bits = view.getUint32(21, true);
        width = (bits & 0x3fff) + 1;
        height = ((bits >>> 14) & 0x3fff) + 1;
    } else if (
        chunk === "VP8 " &&
        bytes.length >= 30 &&
        bytes[23] === 0x9d &&
        bytes[24] === 0x01 &&
        bytes[25] === 0x2a
    ) {
        width = view.getUint16(26, true) & 0x3fff;
        height = view.getUint16(28, true) & 0x3fff;
    } else {
        return undefined;
    }
    return {mimeType: "image/webp", width, height, text: {}};
};
