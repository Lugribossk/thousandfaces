import {readImageInfo} from "./imageInfo.ts";

/**
 * The longest side an attached image is kept at. Vision models work at or below this anyway, and the bytes go along with
 * every later request.
 */
const maxAttachmentSide = 1536;

/**
 * Scales an image down so its longer side is at most the cap, re-encoding as JPEG and renaming the file to match. The
 * file comes back unchanged when it is already small enough or is not an image the app knows. Runs in the renderer,
 * which has Chromium's canvas.
 */
export const shrinkImage = async (name: string, data: Uint8Array): Promise<{name: string; data: Uint8Array}> => {
    const info = readImageInfo(data);
    if (!info || (info.width <= maxAttachmentSide && info.height <= maxAttachmentSide)) {
        return {name, data};
    }
    const scale = maxAttachmentSide / Math.max(info.width, info.height);
    const width = Math.round(info.width * scale);
    const height = Math.round(info.height * scale);

    const bitmap = await createImageBitmap(new Blob([data as Uint8Array<ArrayBuffer>], {type: info.mimeType}));
    try {
        const canvas = new OffscreenCanvas(width, height);
        canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
        const blob = await canvas.convertToBlob({type: "image/jpeg", quality: 0.85});
        return {name: `${name.replace(/\.[^.]+$/, "")}.jpg`, data: new Uint8Array(await blob.arrayBuffer())};
    } finally {
        bitmap.close();
    }
};
