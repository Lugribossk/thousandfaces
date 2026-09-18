import React from "react";

/**
 * The bytes of a picture never change once picked, so the object URL is kept for as long as the app runs, like the URLs
 * of stored images. Releasing it when the image goes away instead would leave the copies that outlive it with a dead
 * URL, and the pictures are few and small.
 */
const imageUrls = new WeakMap<Uint8Array, string>();

/**
 * Shows image bytes that are not in the database, such as a picture picked but not saved yet. Takes the same sizes as
 * StoredImage.
 */
export const MemoryImage: React.FunctionComponent<{
    data: Uint8Array;
    mimeType: string;
    alt?: string;
    /** Pixels, or a CSS length like "100%" to fill the parent. */
    width: number | string;
    height: number | string;
    /** Cover fills the box and clips the overflow, contain shows the whole image with empty space around it. */
    fit?: "cover" | "contain";
    /** Which part of the image survives a cover crop. Top keeps faces in portraits. */
    align?: "center" | "top";
    testId?: string;
}> = ({data, mimeType, alt, width, height, fit = "cover", align = "center", testId}) => {
    let url = imageUrls.get(data);
    if (!url) {
        url = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], {type: mimeType}));
        imageUrls.set(data, url);
    }

    return (
        <img
            src={url}
            alt={alt}
            data-testid={testId}
            style={{width, height, flexShrink: 0, objectFit: fit, objectPosition: align === "top" ? "top" : "center"}}
        />
    );
};
