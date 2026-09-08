import {type Tool, Type} from "@earendil-works/pi-ai";

import {getLogger} from "../app/logging.ts";
import type {Database} from "../db/Database.ts";
import type {DB} from "../db/schema.ts";

import type {ToolResult} from "./tools.ts";

const log = getLogger("prompt");

export const showImageToolName = "show_image";

/**
 * The system prompt section telling the model which images it has, or undefined when there are none so nothing is
 * appended. Without it Gemma 4 never touches the tool, even when asked outright to show something; the tool list alone
 * does not register.
 */
export const imagesPrompt = (keywords: string[]): string | undefined =>
    keywords.length === 0
        ? undefined
        : `You have these images of yourself and your surroundings, which you can show along with a reply by calling the ${showImageToolName} tool with the keyword: ${keywords.map(keyword => `"${keyword}"`).join(", ")}. Show one when the moment fits it, such as when asked to show something or when your expression changes.`;

/**
 * Lets the model show one of the character's extra images with its reply, picked by keyword. Only offered when the
 * character has images, with the keywords as the choices so the model cannot ask for one that does not exist.
 */
export const showImageTool = (keywords: string[]): Tool => ({
    name: showImageToolName,
    description:
        "Show one of your images along with your reply when it fits the moment, such as an expression or a place. Use it sparingly, at most once per reply, and still write the reply itself.",
    parameters: Type.Object({
        keyword: Type.Union(
            keywords.map(keyword => Type.Literal(keyword)),
            {description: "Which image to show."}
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
        return {text: `There is no image with the keyword ${JSON.stringify(keyword)}.`, isError: true};
    }
    db.run(db.query.updateTable("message").set({shownImageId: image.imageId}).where("id", "=", messageId));
    log.debug("Showing the image {keyword}", {keyword});
    return {text: "The image is shown with your reply.", isError: false};
};
