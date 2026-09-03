import {useDb} from "../db/DatabaseProvider.ts";

type EncodedImage = {src: string; width: number; height: number};

/** Image rows never change once inserted, so the encoded data URL can be kept for as long as the app runs. */
const encodedImages = new Map<string, EncodedImage>();

export type StoredImageProps = {
    imageId: string;
    width: number;
    height: number;
    /** Cover fills the box and clips the overflow, contain shows the whole image with empty space around it. */
    fit?: "cover" | "contain";
    /** Which part of the image survives a cover crop. Top keeps faces in portraits. */
    align?: "center" | "top";
    testId?: string;
};

/**
 * Shows an image from the image table at a fixed size. Renders nothing if the row is gone. gpuix's <img> has no
 * object-position and parents clip rectangularly (see gpuix-quirks.md), so cover is done by sizing the image explicitly
 * inside a clipping box.
 */
export const StoredImage = ({imageId, width, height, fit = "cover", align = "center", testId}: StoredImageProps) => {
    const db = useDb("image");

    let image = encodedImages.get(imageId);
    if (image === undefined) {
        const row = db.findOne(
            db.query.selectFrom("image").select(["mimeType", "width", "height", "data"]).where("id", "=", imageId)
        );
        if (!row) {
            return null;
        }
        image = {
            src: `data:${row.mimeType};base64,${Buffer.from(row.data).toString("base64")}`,
            width: row.width,
            height: row.height
        };
        encodedImages.set(imageId, image);
    }

    if (fit === "contain") {
        return <img src={image.src} objectFit="contain" testId={testId} style={{width, height, flexShrink: 0}} />;
    }

    const scale = Math.max(width / image.width, height / image.height);
    return (
        <div
            testId={testId}
            style={{
                display: "flex",
                width,
                height,
                flexShrink: 0,
                overflow: "hidden",
                alignItems: align === "top" ? "flex-start" : "center",
                justifyContent: "center"
            }}
        >
            <img
                src={image.src}
                objectFit="fill"
                style={{
                    width: Math.round(image.width * scale),
                    height: Math.round(image.height * scale),
                    flexShrink: 0
                }}
            />
        </div>
    );
};
