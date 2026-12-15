import type {Tool} from "@earendil-works/pi-ai";
import Type from "typebox";

import {getLogger} from "../app/logging.ts";
import type {Database} from "../db/Database.ts";
import type {DB} from "../db/schema.ts";

import {
    imageShownResult,
    imagesPrompt as imagesPromptText,
    noSuchImageResult,
    showImageKeywordDescription,
    showImageToolDescription
} from "./promptTexts.ts";
import type {ToolResult} from "./tools.ts";

const log = getLogger("prompt");

export const showImageToolName = "show_image";

/** The system prompt section telling the model which images it has, or undefined when there are none. */
export const imagesPrompt = (keywords: string[]): string | undefined => imagesPromptText(showImageToolName, keywords);

/**
 * Lets the model show one of the character's extra images with its reply, picked by keyword. Only offered when the
 * character has images, with the keywords as the choices so the model cannot ask for one that does not exist.
 */
export const showImageTool = (keywords: string[]): Tool => ({
    name: showImageToolName,
    description: showImageToolDescription,
    parameters: Type.Object({
        keyword: Type.Union(
            keywords.map(keyword => Type.Literal(keyword)),
            {description: showImageKeywordDescription}
        )
    })
});

/** Attaches the character image with the keyword to the reply. A later call in the same reply replaces the earlier. */
export const showImage = (
    db: Database<Pick<DB, "characterImage" | "message">>,
    messageId: string,
    characterId: string,
    keyword: unknown
): ToolResult => {
    const image =
        typeof keyword === "string"
            ? db.findOne(
                  db.query
                      .selectFrom("characterImage")
                      .select("imageId")
                      .where("characterId", "=", characterId)
                      .where("keyword", "=", keyword)
              )
            : undefined;
    if (!image) {
        return {text: noSuchImageResult(keyword), isError: true};
    }
    db.run(db.query.updateTable("message").set({shownImageId: image.imageId}).where("id", "=", messageId));
    log.debug("Showing the image {keyword}", {keyword});
    return {text: imageShownResult, isError: false};
};
