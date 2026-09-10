import {useDb} from "../db/DatabaseProvider.ts";

/** Image rows never change once inserted, so the object URL can be kept for as long as the app runs. */
const imageUrls = new Map<string, string>();

export type StoredImageProps = {
    imageId: string;
    /** Pixels, or a CSS length like "100%" to fill the parent. */
    width: number | string;
    height: number | string;
    /** Cover fills the box and clips the overflow, contain shows the whole image with empty space around it. */
    fit?: "cover" | "contain";
    /** Which part of the image survives a cover crop. Top keeps faces in portraits. */
    align?: "center" | "top";
    testId?: string;
};

/** Shows an image from the image table at the given size. Renders nothing if the row is gone. */
export const StoredImage = ({imageId, width, height, fit = "cover", align = "center", testId}: StoredImageProps) => {
    const db = useDb("image");

    let url = imageUrls.get(imageId);
    if (!url) {
        const row = db.findOne(db.query.selectFrom("image").select(["mimeType", "data"]).where("id", "=", imageId));
        if (!row) {
            return null;
        }
        url = URL.createObjectURL(new Blob([row.data as Uint8Array<ArrayBuffer>], {type: row.mimeType}));
        imageUrls.set(imageId, url);
    }

    return (
        <img
            src={url}
            data-testid={testId}
            style={{width, height, flexShrink: 0, objectFit: fit, objectPosition: align === "top" ? "top" : "center"}}
        />
    );
};
