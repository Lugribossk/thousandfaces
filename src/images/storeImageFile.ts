import {getLogger} from "../app/logging.ts";
import type {Database} from "../db/Database.ts";
import type {DB} from "../db/schema.ts";

import {readImageInfo} from "./imageInfo.ts";

const log = getLogger("images");

/** For file dialogs, matching what storeImageFile accepts. */
export const imageFileFilters = [{name: "Images", extensions: ["png", "jpg", "jpeg", "webp"]}];

/** The file is not a PNG, JPEG or WebP image, which the UI says in the user's language. */
export class UnsupportedImageError extends Error {}

/** Stores the image file's bytes in a new image row and returns its id. Throws when it is not a PNG, JPEG or WebP. */
export const storeImageFile = (db: Database<Pick<DB, "image">>, name: string, data: Uint8Array): string => {
    const info = readImageInfo(data);
    if (!info) {
        throw new UnsupportedImageError("Only PNG, JPEG and WebP images are supported.");
    }
    log.debug("Storing {name} as {mimeType} {width}x{height}", {name, ...info});
    return db.run(
        db.query
            .insertInto("image")
            .values({mimeType: info.mimeType, width: info.width, height: info.height, data})
            .returning("id")
    ).id;
};
