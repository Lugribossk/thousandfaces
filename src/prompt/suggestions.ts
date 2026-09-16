import type {Selectable} from "kysely";

import type {Message} from "../db/schema.ts";

import type {Completer} from "./Completer.ts";
import {type MacroNames, resolveMacros} from "./macros.ts";
import {conversationNamePrompt, withLanguage} from "./promptTexts.ts";

/** Long conversations are cut down to what fits comfortably in a small local model's context. */
const maxTranscriptChars = 6000;

const transcript = (messages: Selectable<Message>[], names: MacroNames): string => {
    const lines = messages
        .filter(message => message.content !== null)
        .map(
            message => `${message.role === "user" ? names.user : names.char}: ${resolveMacros(message.content!, names)}`
        );
    const text = lines.join("\n\n");
    return text.length > maxTranscriptChars ? `${text.slice(0, maxTranscriptChars)}\n\n[...]` : text;
};

/** Asks the model for a short title for the conversation so far. */
export const suggestConversationName = async (
    llm: Completer,
    messages: Selectable<Message>[],
    names: MacroNames,
    language: string,
    signal?: AbortSignal
): Promise<string> => {
    const answer = await llm.complete({
        systemPrompt: withLanguage(conversationNamePrompt, language),
        prompt: transcript(messages, names),
        signal
    });
    // Small models tend to quote the title or add a line of commentary anyway.
    return answer
        .split("\n")[0]!
        .replace(/^["'“”]+|["'“”.]+$/g, "")
        .trim();
};
