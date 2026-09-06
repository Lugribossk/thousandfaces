import type {Selectable} from "kysely";

import type {Message} from "../db/schema.ts";

import type {Llm} from "./Llm.ts";

/** Long conversations are cut down to what fits comfortably in a small local model's context. */
const maxTranscriptChars = 6000;

const transcript = (messages: Selectable<Message>[], characterName: string): string => {
    const lines = messages
        .filter(message => message.content !== null)
        .map(message => `${message.role === "user" ? "User" : characterName}: ${message.content}`);
    const text = lines.join("\n\n");
    return text.length > maxTranscriptChars ? `${text.slice(0, maxTranscriptChars)}\n\n[...]` : text;
};

/** Asks the model for a short title for the conversation so far. */
export const suggestConversationName = async (
    llm: Llm,
    messages: Selectable<Message>[],
    characterName: string,
    signal?: AbortSignal
): Promise<string> => {
    const answer = await llm.complete({
        systemPrompt:
            "You title roleplay conversations. Answer with only the title: at most six words, no quotes, no trailing " +
            "punctuation.",
        prompt: transcript(messages, characterName),
        signal
    });
    // Small models tend to quote the title or add a line of commentary anyway.
    return answer
        .split("\n")[0]!
        .replace(/^["'“”]+|["'“”.]+$/g, "")
        .trim();
};
