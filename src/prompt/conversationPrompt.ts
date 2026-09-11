import type {Context, Message as LlmMessage} from "@earendil-works/pi-ai";
import type {Selectable} from "kysely";

import {toBase64} from "../data/bytes.ts";
import type {Database} from "../db/Database.ts";
import type {Conversation} from "../db/schema.ts";

import {type AssembledContext, assembleContext} from "./assembleContext.ts";
import {characterLore} from "./lore.ts";
import {activeMemories} from "./memories.ts";
import {MessageTree} from "./messageTree.ts";
import {personaName} from "./personas.ts";
import {continueInstruction, rewriteInstruction} from "./promptTexts.ts";

/** What the prompt is built for. */
export type ConversationPromptRequest = {
    /** The last message of the chain sent to the model: the parent for a reply, the reply itself for a rewrite or continuation. */
    leafId: string;
    /** Set when rewriting the draft at the leaf, empty for a substantially different take. */
    rewriteDirection?: string;
    /** Set when continuing the reply at the leaf. */
    continuing?: boolean;
};

/**
 * The prompt for a generation, assembled by the shared assembleContext with the attachments that go as pixels embedded
 * in. A rewrite or continuation sends the chain up to and including the reply, the scene it was written against so a
 * prefix cache of normal replies also covers it, followed by the instruction in place of the reminder, and offers no
 * tools.
 */
export const conversationPrompt = (
    db: Database,
    conversation: Selectable<Conversation>,
    {leafId, rewriteDirection, continuing}: ConversationPromptRequest,
    /** Whether the model takes images, which decides if attachments are sent or only mentioned. */
    canSeeImages: boolean
): Context => {
    const rewriting = rewriteDirection !== undefined;
    const instructed = rewriting || continuing === true;
    const {name: characterName} = db.findUnique(
        db.query.selectFrom("character").select("name").where("id", "=", conversation.characterId)
    );
    const userName = personaName(db, conversation.personaId);
    const memories = activeMemories(db, conversation.characterId, conversation.id, leafId);
    const imageKeywords = instructed
        ? []
        : db
              .findAll(
                  db.query
                      .selectFrom("characterImage")
                      .select("keyword")
                      .where("characterId", "=", conversation.characterId)
                      .orderBy("createdAt")
              )
              .map(image => image.keyword.trim());
    const tree = new MessageTree(
        db.findAll(db.query.selectFrom("message").selectAll().where("conversationId", "=", conversation.id))
    );
    const chain = tree.activePath(leafId).map(entry => entry.message);
    const assembled = assembleContext({
        conversation,
        characterName,
        userName,
        chain,
        lore: characterLore(db, conversation.characterId),
        memories: memories.map(memory => memory.content),
        imageKeywords,
        canSeeImages,
        withReminder: !instructed
    });
    const systemPrompt = assembled.systemParts.map(part => part.text).join("\n\n");
    const messages = toMessages(db, assembled);
    if (rewriting) {
        messages.push({
            role: "user",
            content: rewriteInstruction(characterName, rewriteDirection),
            timestamp: Date.now()
        });
    } else if (continuing) {
        messages.push({role: "user", content: continueInstruction(characterName), timestamp: Date.now()});
    }
    return {
        systemPrompt: systemPrompt === "" ? undefined : systemPrompt,
        messages,
        tools: instructed ? undefined : assembled.tools
    };
};

/** The assembled messages as pi-ai messages, with the attachments that go as pixels embedded in. */
const toMessages = (db: Database, assembled: AssembledContext): LlmMessage[] =>
    assembled.messages.map((message): LlmMessage => {
        if (message.role !== "user") {
            return {
                role: "assistant",
                content: [{type: "text", text: message.text}],
                api: "",
                provider: "",
                model: message.model ?? "",
                usage: {
                    input: 0,
                    output: 0,
                    cacheRead: 0,
                    cacheWrite: 0,
                    totalTokens: 0,
                    cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0}
                },
                stopReason: "stop",
                timestamp: message.timestamp
            };
        }
        if (message.imageId === undefined) {
            return {role: "user", content: message.text, timestamp: message.timestamp};
        }
        // The row is there as long as the id is: deleting an image nulls the reference.
        const image = db.findUnique(
            db.query.selectFrom("image").select(["mimeType", "data"]).where("id", "=", message.imageId)
        );
        return {
            role: "user",
            content: [
                {type: "text", text: message.text},
                {type: "image", data: toBase64(image.data), mimeType: image.mimeType}
            ],
            timestamp: message.timestamp
        };
    });
