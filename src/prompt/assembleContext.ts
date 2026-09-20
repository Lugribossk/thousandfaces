import type {Tool} from "@earendil-works/pi-ai";
import type {Selectable} from "kysely";

import {parseDbTimestamp} from "../data/timestamps.ts";
import type {Conversation, Message, Summary} from "../db/schema.ts";

import {imagesPrompt, showImageTool} from "./characterImages.ts";
import {memoriesPartLabel, summaryPartLabel} from "./contextBudget.ts";
import {type LoreCandidate, loreScanDepth, selectLore} from "./lore.ts";
import {type MacroNames, resolveMacros} from "./macros.ts";
import {rememberTool} from "./memories.ts";
import {lorePrompt, memoriesPrompt, summaryPart, unseenAttachmentNote} from "./promptTexts.ts";

/** How many of the newest attached images are sent as pixels; the rest are only mentioned. */
const maxImagesSent = 3;

/** The attachments among the messages that go to the model as pixels: the newest few, since each costs tokens every turn. */
export const sentAttachmentImageIds = (messages: Pick<Selectable<Message>, "attachmentImageId">[]): string[] =>
    messages
        .flatMap(message => (message.attachmentImageId === null ? [] : [message.attachmentImageId]))
        .slice(-maxImagesSent);

/** One layer of the system prompt, so the inspector can name where each bit came from. */
type PromptPart = {label: string; text: string};

/**
 * A message as it goes to the model, macros resolved and its attachment either sent or only mentioned. A system message
 * is the reminder standing on its own, for servers whose chat template takes one inside the history.
 */
export type PromptMessage = {
    role: "user" | "assistant" | "system";
    text: string;
    /** The attachment sent as pixels along with the text, undefined when there is none or the model cannot see it. */
    imageId: string | undefined;
    /** The model that wrote an assistant message, null for user messages. */
    model: string | null;
    timestamp: number;
};

/** The whole prompt for a reply, the same thing whether it is sent or only looked at. */
export type AssembledContext = {
    systemParts: PromptPart[];
    messages: PromptMessage[];
    tools: Tool[];
    /** How the model's thinking is made to begin, macros resolved; undefined when off or empty. */
    thinkingPrefill: string | undefined;
};

/**
 * Assembles the prompt for a reply from plain data: the conversation's frozen prompt and immersion prompt, the lore
 * the recent messages call for, the memories that apply, the summary of the older messages, the character images the
 * model can show and the chain of messages, with the name macros resolved. The conversation's reminder goes after the
 * newest user message as the last thing the model reads. Read by the reply generator to build the request and by the
 * inspector to show what a reply would send.
 */
export const assembleContext = ({
    conversation,
    characterName,
    userName,
    chain: fullChain,
    lore,
    memories,
    summary,
    imageKeywords,
    canSeeImages,
    withReminder = true,
    reminderAsSystem = false,
    withThinkingPrefill = false
}: {
    conversation: Pick<Selectable<Conversation>, "prompt" | "immersionPrompt" | "reminderPrompt" | "thinkingPrefill">;
    characterName: string;
    /** The persona's name, which the {{user}} macro resolves to. */
    userName: string;
    /** The reply's message and its chain of parents, newest last. */
    chain: Pick<Selectable<Message>, "id" | "role" | "content" | "createdAt" | "attachmentImageId" | "model">[];
    /** The enabled lore entries of the character's books, of which the newest messages pick the ones sent. */
    lore: LoreCandidate[];
    /** The memory contents that apply, in the order they go into the prompt. */
    memories: string[];
    /** The story so far, which replaces the chain up to and including its anchor. Ignored when the anchor is not on it. */
    summary?: Pick<Selectable<Summary>, "anchorMessageId" | "content">;
    imageKeywords: string[];
    /** Whether the model takes images, which decides if attachments are sent or only mentioned. */
    canSeeImages: boolean;
    /** Off when another instruction ends the chain instead, as for a rewrite or continuation. */
    withReminder?: boolean;
    /** Whether the reminder is a system message of its own after the newest user message rather than part of it. */
    reminderAsSystem?: boolean;
    /** Whether the server continues a partial thinking block, which is what the prefill needs. */
    withThinkingPrefill?: boolean;
}): AssembledContext => {
    const names: MacroNames = {char: characterName, user: userName};
    const anchorIndex = summary ? fullChain.findIndex(message => message.id === summary.anchorMessageId) : -1;
    const chain = fullChain.slice(anchorIndex + 1);
    // Keywords are looked for with the names filled in, so a persona's name in a key works.
    const scannedText = chain
        .slice(-loreScanDepth)
        .map(message => resolveMacros(message.content ?? "", names))
        .join("\n");
    const systemParts: PromptPart[] = [
        {label: "Conversation prompt", text: conversation.prompt},
        {label: "Lore", text: lorePrompt(selectLore(lore, scannedText)) ?? ""},
        {label: memoriesPartLabel, text: memoriesPrompt(memories) ?? ""},
        {label: summaryPartLabel, text: anchorIndex === -1 ? "" : summaryPart(summary!.content)},
        {label: "Character images", text: imagesPrompt(imageKeywords) ?? ""},
        {label: "Immersion prompt", text: conversation.immersionPrompt}
    ]
        .map(part => ({...part, text: part.text.trim()}))
        .filter(part => part.text !== "")
        .map(part => ({...part, text: resolveMacros(part.text, names)}));

    const sentImages = new Set(canSeeImages ? sentAttachmentImageIds(chain) : []);
    const messages = chain.flatMap<PromptMessage>(message => {
        // Failed replies that produced nothing have no content to send along.
        if (message.content === null) {
            return [];
        }
        const timestamp = parseDbTimestamp(message.createdAt).getTime();
        const imageId =
            message.attachmentImageId !== null && sentImages.has(message.attachmentImageId)
                ? message.attachmentImageId
                : undefined;
        let text = resolveMacros(message.content, names);
        if (message.attachmentImageId !== null && imageId === undefined) {
            text += `\n\n${unseenAttachmentNote}`;
        }
        return [{role: message.role, text, imageId, model: message.model, timestamp}];
    });
    // Only a user message can carry it: after an assistant message it would read as a stray line of the reply.
    const last = messages.at(-1);
    const reminder = conversation.reminderPrompt.trim();
    if (withReminder && reminder !== "" && last?.role === "user") {
        const text = resolveMacros(reminder, names);
        if (reminderAsSystem) {
            messages.push({role: "system", text, imageId: undefined, model: null, timestamp: last.timestamp});
        } else {
            last.text += `\n\n${text}`;
        }
    }
    const thinkingPrefill = conversation.thinkingPrefill.trim();

    const tools: Tool[] = [rememberTool];
    if (imageKeywords.length > 0) {
        tools.push(showImageTool(imageKeywords));
    }
    return {
        systemParts,
        messages,
        tools,
        thinkingPrefill:
            withThinkingPrefill && thinkingPrefill !== "" ? resolveMacros(thinkingPrefill, names) : undefined
    };
};
