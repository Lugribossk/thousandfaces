export type ImageInfo = {
    mimeType: "image/png" | "image/jpeg";
    width: number;
    height: number;
    /** PNG tEXt chunks by keyword, which is where Tavern character cards keep their data. Empty for JPEG. */
    text: Record<string, string>;
};

const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const latin1 = (bytes: Uint8Array): string => new TextDecoder("latin1").decode(bytes);

/** Reads the dimensions and metadata out of the headers of a PNG or JPEG file. Undefined when it is neither. */
export const readImageInfo = (bytes: Uint8Array): ImageInfo | undefined => {
    if (pngSignature.every((byte, index) => bytes[index] === byte)) {
        return readPng(bytes);
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
        return readJpeg(bytes);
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
