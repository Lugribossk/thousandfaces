import type {Selectable} from "kysely";

import type {MacroNames} from "../data/macros.ts";
import type {Message} from "../db/schema.ts";

import type {Completer} from "./Completer.ts";

/** Long conversations are cut down to what fits comfortably in a small local model's context. */
const maxTranscriptChars = 6000;

const transcript = (messages: Selectable<Message>[], names: MacroNames): string => {
    const lines = messages
        .filter(message => message.content !== null)
        .map(message => `${message.role === "user" ? names.user : names.char}: ${message.content}`);
    const text = lines.join("\n\n");
    return text.length > maxTranscriptChars ? `${text.slice(0, maxTranscriptChars)}\n\n[...]` : text;
};

/** Asks the model for a short title for the conversation so far. */
export const suggestConversationName = async (
    llm: Completer,
    messages: Selectable<Message>[],
    names: MacroNames,
    signal?: AbortSignal
): Promise<string> => {
    const answer = await llm.complete({
        systemPrompt:
            "You title roleplay conversations. Answer with only the title: at most six words, no quotes, no trailing " +
            "punctuation.",
        prompt: transcript(messages, names),
        signal
    });
    // Small models tend to quote the title or add a line of commentary anyway.
    return answer
        .split("\n")[0]!
        .replace(/^["'“”]+|["'“”.]+$/g, "")
        .trim();
};
