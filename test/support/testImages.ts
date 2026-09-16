import zlib from "node:zlib";

type Rgb = [number, number, number];

/** A valid RGB PNG, with optional tEXt chunks, for seeds and tests that need a real image. The color may vary per pixel. */
export const createPng = (
    width: number,
    height: number,
    {
        color = [0x3b, 0x82, 0xf6],
        text = {}
    }: {color?: Rgb | ((x: number, y: number) => Rgb); text?: Record<string, string>} = {}
): Buffer => {
    const scanlines = Buffer.alloc((1 + width * 3) * height);
    for (let y = 0; y < height; y++) {
        const start = y * (1 + width * 3);
        // Filter byte 0 (none), then RGB per pixel.
        for (let x = 0; x < width; x++) {
            scanlines.set(typeof color === "function" ? color(x, y) : color, start + 1 + x * 3);
        }
    }

    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8; // bit depth
    header[9] = 2; // color type RGB

    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", header),
        ...Object.entries(text).map(([keyword, value]) =>
            chunk(
                "tEXt",
                Buffer.concat([Buffer.from(keyword, "latin1"), Buffer.from([0]), Buffer.from(value, "latin1")])
            )
        ),
        chunk("IDAT", zlib.deflateSync(scanlines)),
        chunk("IEND", Buffer.alloc(0))
    ]);
};

const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const typeAndData = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(typeAndData));
    return Buffer.concat([length, typeAndData, crc]);
};

/**
 * The header of a WebP file in one of its three layouts with the dimensions filled in, no image data. Lossy is the plain
 * VP8 bitstream, lossless is VP8L, and extended is the VP8X container that files with alpha or animation use.
 */
export const createWebpHeader = (width: number, height: number, layout: "lossy" | "lossless" | "extended"): Buffer => {
    let payload: Buffer;
    if (layout === "extended") {
        payload = Buffer.alloc(10);
        payload.writeUIntLE(width - 1, 4, 3);
        payload.writeUIntLE(height - 1, 7, 3);
    } else if (layout === "lossless") {
        payload = Buffer.alloc(5);
        payload[0] = 0x2f;
        payload.writeUInt32LE((width - 1) | ((height - 1) << 14), 1);
    } else {
        payload = Buffer.alloc(10);
        payload.set([0x9d, 0x01, 0x2a], 3);
        payload.writeUInt16LE(width, 6);
        payload.writeUInt16LE(height, 8);
    }
    const fourcc = {extended: "VP8X", lossless: "VP8L", lossy: "VP8 "}[layout];
    const size = Buffer.alloc(4);
    size.writeUInt32LE(payload.length);
    const riffSize = Buffer.alloc(4);
    riffSize.writeUInt32LE(4 + 8 + payload.length);
    return Buffer.concat([Buffer.from("RIFF"), riffSize, Buffer.from("WEBP"), Buffer.from(fourcc), size, payload]);
};

/** The bare minimum of a JPEG: a JFIF header and a baseline start-of-frame segment with the dimensions, no image data. */
export const createJpegHeader = (width: number, height: number): Buffer => {
    const frame = Buffer.alloc(17);
    frame.writeUInt16BE(0xffc0, 0);
    frame.writeUInt16BE(17 - 2, 2);
    frame[4] = 8; // precision
    frame.writeUInt16BE(height, 5);
    frame.writeUInt16BE(width, 7);
    frame[9] = 3; // components
    return Buffer.concat([
        Buffer.from([0xff, 0xd8]),
        Buffer.from([
            0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00
        ]),
        frame,
        Buffer.from([0xff, 0xd9])
    ]);
};
