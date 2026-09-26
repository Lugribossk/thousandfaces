import type {Database} from "../db/Database.ts";
import type {DB} from "../db/schema.ts";

/**
 * Deletes the images among the given ones that no message has attached any more. For after deleting messages, whose
 * foreign key only unlinks the image, while an edited message keeps sharing its original's attachment.
 */
export const deleteUnusedAttachments = (db: Database<Pick<DB, "image" | "message">>, imageIds: string[]): void => {
    if (imageIds.length === 0) {
        return;
    }
    db.run(
        db.query
            .deleteFrom("image")
            .where("id", "in", imageIds)
            .where(eb =>
                eb.not(
                    eb.exists(
                        eb
                            .selectFrom("message")
                            .select("message.id")
                            .whereRef("message.attachmentImageId", "=", "image.id")
                    )
                )
            )
    );
};
