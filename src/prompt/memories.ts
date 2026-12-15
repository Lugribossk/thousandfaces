import type {Tool} from "@earendil-works/pi-ai";
import type {Selectable} from "kysely";
import Type from "typebox";

import {getLogger} from "../app/logging.ts";
import type {Database} from "../db/Database.ts";
import type {DB, Memory} from "../db/schema.ts";

import {
    nothingToRememberResult,
    rememberContentDescription,
    rememberToolDescription,
    rememberedResult
} from "./promptTexts.ts";
import type {ToolResult} from "./tools.ts";

const log = getLogger("prompt");

/**
 * Lets the model save a memory while replying. The description carries the instructions since the conversation prompt
 * is frozen and should not have to mention tools.
 */
export const rememberTool: Tool = {
    name: "remember",
    description: rememberToolDescription,
    parameters: Type.Object({
        content: Type.String({description: rememberContentDescription})
    })
};

/** Saves what the model asked to remember, tied to the reply it was said in so it follows the active branch. */
export const remember = (
    db: Database<Pick<DB, "memory">>,
    messageId: string,
    characterId: string,
    content: unknown
): ToolResult => {
    if (typeof content !== "string" || content.trim() === "") {
        return {text: nothingToRememberResult, isError: true};
    }
    db.run(db.query.insertInto("memory").values({characterId, sourceMessageId: messageId, content: content.trim()}));
    log.debug("Remembered: {content}", {content});
    return {text: rememberedResult, isError: false};
};

/**
 * The memories that apply when replying to the given message: those saved on its chain of parents, those on the active
 * branch of the character's other conversations, and those added by hand. Memories on branches that were swiped away
 * are left out, so what the character remembers follows what actually happened.
 */
export const activeMemories = (
    db: Database<Pick<DB, "conversation" | "memory" | "message">>,
    characterId: string,
    conversationId: string,
    parentMessageId: string
): Selectable<Memory>[] =>
    db.findAll(
        db.query
            .withRecursive("path(id, parentId)", qb =>
                qb
                    .selectFrom("message")
                    .select(["message.id", "message.parentId"])
                    .where(eb =>
                        eb.or([
                            eb("message.id", "=", parentMessageId),
                            eb(
                                "message.id",
                                "in",
                                eb
                                    .selectFrom("conversation")
                                    .select("conversation.activeLeafId")
                                    .where("conversation.characterId", "=", characterId)
                                    .where("conversation.id", "!=", conversationId)
                                    .where("conversation.activeLeafId", "is not", null)
                                    .$narrowType<{activeLeafId: string}>()
                            )
                        ])
                    )
                    .unionAll(step =>
                        step
                            .selectFrom("message")
                            .innerJoin("path", "path.parentId", "message.id")
                            .select(["message.id", "message.parentId"])
                    )
            )
            .selectFrom("memory")
            .selectAll("memory")
            .where("memory.characterId", "=", characterId)
            .where(eb =>
                eb.or([
                    eb("memory.sourceMessageId", "is", null),
                    eb("memory.sourceMessageId", "in", eb.selectFrom("path").select("path.id"))
                ])
            )
            .orderBy("memory.createdAt")
            .orderBy("memory.id")
    );

/**
 * The memories a conversation that has not started yet would begin with: those on the active branch of each of the
 * character's conversations plus those added by hand. The ids that match nothing stand for the conversation to come.
 */
export const startingMemories = (
    db: Database<Pick<DB, "conversation" | "memory" | "message">>,
    characterId: string
): Selectable<Memory>[] => activeMemories(db, characterId, "", "");
