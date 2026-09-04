import fs from "node:fs";

import type {Database} from "../db/Database.ts";
import type {DB} from "../db/schema.ts";
import {getLogger} from "../logging.ts";

import {readImageInfo} from "./imageInfo.ts";

const log = getLogger("images");

/** Reads the image file into a new image row and returns its id. Throws when it is not a PNG or JPEG. */
export const storeImageFile = (db: Database<Pick<DB, "image">>, path: string): string => {
    const data = fs.readFileSync(path);
    const info = readImageInfo(data);
    if (!info) {
        throw new Error("Only PNG and JPEG images are supported.");
    }
    log.debug("Storing {path} as {mimeType} {width}x{height}", {path, ...info});
    return db.run(
        db.query
            .insertInto("image")
            .values({mimeType: info.mimeType, width: info.width, height: info.height, data})
            .returning("id")
    ).id;
};
