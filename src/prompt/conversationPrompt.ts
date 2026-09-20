import type {Context, Message as LlmMessage} from "@earendil-works/pi-ai";
import type {Selectable} from "kysely";

import {toBase64} from "../data/bytes.ts";
import type {Database} from "../db/Database.ts";
import type {Conversation, DB, Summary} from "../db/schema.ts";

import {type AssembledContext, assembleContext, type PromptMessage} from "./assembleContext.ts";
import {type LoreCandidate, characterLore} from "./lore.ts";
import {activeMemories} from "./memories.ts";
import {MessageTree} from "./messageTree.ts";
import {personaName} from "./personas.ts";
import {continueInstruction, rewriteInstruction} from "./promptTexts.ts";
import {activeSummary} from "./summaries.ts";

/** What the prompt draws from the database besides the chain itself. */
export type PromptInputs = {
    lore: LoreCandidate[];
    /** The memory contents that apply, in prompt order. */
    memories: string[];
    /** The summary standing in for the older messages, if one applies to the branch. */
    summary: Selectable<Summary> | undefined;
    imageKeywords: string[];
};

/**
 * Gathers the inputs for a prompt ending at the given leaf, including the walks up the branch for memories and the
 * summary. Nothing here depends on the model or on the text of the messages, so the page reads it once per render and
 * shares it with everything that sizes or shows the next prompt.
 */
export const promptInputs = (
    db: Database<
        Pick<
            DB,
            "characterImage" | "characterLorebook" | "conversation" | "loreEntry" | "memory" | "message" | "summary"
        >
    >,
    conversation: Pick<Selectable<Conversation>, "id" | "characterId">,
    /** Undefined when the conversation has no messages yet, in which case no memories or summary apply. */
    leafId: string | undefined
): PromptInputs => ({
    lore: characterLore(db, conversation.characterId),
    memories: leafId
        ? activeMemories(db, conversation.characterId, conversation.id, leafId).map(memory => memory.content)
        : [],
    summary: leafId ? activeSummary(db, conversation.id, leafId) : undefined,
    imageKeywords: db
        .findAll(
            db.query
                .selectFrom("characterImage")
                .select("keyword")
                .where("characterId", "=", conversation.characterId)
                .orderBy("createdAt")
        )
        .map(image => image.keyword)
});

/** What the prompt is built for. */
export type ConversationPromptRequest = {
    /** The last message of the chain sent to the model: the parent for a reply, the reply itself for a rewrite or continuation. */
    leafId: string;
    /** Set when rewriting the draft at the leaf, empty for a substantially different take. */
    rewriteDirection?: string;
    /** Set when continuing the reply at the leaf. */
    continuing?: boolean;
};

/** What the model and its server take, which decides how the prompt is shaped for them. */
export type PromptFeatures = {
    /** Whether the model takes images, which decides if attachments are sent or only mentioned. */
    canSeeImages: boolean;
    /** Whether the server's chat template takes a system message inside the history, where the reminder then goes. */
    systemInHistory: boolean;
    /** Whether the server continues a partial thinking block, with thinking on. */
    thinkingPrefill: boolean;
};

/**
 * What goes to the model beyond what pi-ai's Context can hold, for the request payload hook to put in place, see
 * payloadHook.ts in the llm folder.
 */
export type PromptExtras = {
    /** The reminder as a system message after the newest user message. */
    reminder?: string;
    /** How the model's thinking is made to begin. */
    thinkingPrefill?: string;
};

/**
 * The prompt for a generation, assembled by the shared assembleContext with the attachments that go as pixels embedded
 * in. A rewrite or continuation sends the chain up to and including the reply, the scene it was written against so a
 * prefix cache of normal replies also covers it, followed by the instruction in place of the reminder, and offers no
 * tools. The assembled parts come along for sizing the prompt before it is sent.
 */
export const conversationPrompt = (
    db: Database,
    conversation: Selectable<Conversation>,
    {leafId, rewriteDirection, continuing}: ConversationPromptRequest,
    features: PromptFeatures
): {context: Context; assembled: AssembledContext; extras: PromptExtras} => {
    const rewriting = rewriteDirection !== undefined;
    const instructed = rewriting || continuing === true;
    const {name: characterName} = db.findUnique(
        db.query.selectFrom("character").select("name").where("id", "=", conversation.characterId)
    );
    const userName = personaName(db, conversation.personaId);
    const inputs = promptInputs(db, conversation, leafId);
    const tree = new MessageTree(
        db.findAll(db.query.selectFrom("message").selectAll().where("conversationId", "=", conversation.id))
    );
    const chain = tree.activePath(leafId).map(entry => entry.message);
    const assembled = assembleContext({
        conversation,
        characterName,
        userName,
        chain,
        ...inputs,
        // An instructed generation offers no tools, so the image tool's keywords stay out of the system prompt too.
        imageKeywords: instructed ? [] : inputs.imageKeywords,
        canSeeImages: features.canSeeImages,
        withReminder: !instructed,
        reminderAsSystem: features.systemInHistory,
        withThinkingPrefill: features.thinkingPrefill
    });
    const systemPrompt = assembled.systemParts.map(part => part.text).join("\n\n");
    const messages = toMessages(db, assembled);
    const extras: PromptExtras = {
        reminder: assembled.messages.find(message => message.role === "system")?.text,
        thinkingPrefill: assembled.thinkingPrefill
    };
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
        context: {
            systemPrompt: systemPrompt === "" ? undefined : systemPrompt,
            messages,
            tools: instructed ? undefined : assembled.tools
        },
        assembled,
        extras
    };
};

/**
 * The assembled messages as pi-ai messages, with the attachments that go as pixels embedded in. A system message has no
 * place in a Context and goes through the extras instead.
 */
const toMessages = (db: Database, assembled: AssembledContext): LlmMessage[] =>
    assembled.messages.flatMap((message): LlmMessage[] => {
        if (message.role === "system") {
            return [];
        }
        return [toMessage(db, message)];
    });

const toMessage = (db: Database, message: PromptMessage): LlmMessage => {
    if (message.role === "assistant") {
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
};
