import {parseObjects, textField, textListField} from "../llm/jsonAnswer.ts";

import type {Completer} from "./Completer.ts";

/** A suggested character, shaped like the fields of the character form. */
export type CharacterSuggestion = {
    name: string;
    prompt: string;
    scenario: string;
    examples: string;
    greetings: string[];
};

export const maxCharacterSuggestionCount = 5;

/** The immersion prompt of the matched profile goes under the instructions, so mature characters do not get hedged. */
const withImmersion = (systemPrompt: string, immersion: string): string =>
    [systemPrompt, immersion.trim()].filter(part => part !== "").join("\n\n");

/** Several at once for the same reason as the scenario creator: the model sees its earlier ones and steers away. */
const suggestSystemPrompt = `You create characters for roleplay conversations. Each character is described in the fields of a character card, which a language model later uses to play the character in conversation with the user.

Fields:
- name: the character's name.
- prompt: who the character is, in the second person. Looks, personality, background, what they want, and how they speak. Concrete and specific rather than generic, two to four paragraphs. Write {{char}} for the character's name and {{user}} for the user's.
- scenario: one paragraph describing the situation a conversation starts in: where and when, why the character and the user are together, what is about to happen.
- examples: a few exchanges showing how the character speaks, each line starting with "{{user}}:" or "{{char}}:", separated into exchanges by lines containing only <START>.
- greetings: one to three possible first messages from the character, in their voice, present tense, already inside the scene. Everything the character says goes in double quotes, the character's actions go between asterisks, and narration is plain text. Build them differently from each other.

Guidelines:
- Make the characters differ from each other in kind, setting and temperament. Do not hand in the same idea in different clothes.
- Give each a distinct voice that shows in the examples and greetings.
- Everything must fit in the reply.

Reply with only a JSON object of this shape and nothing else:
{"characters": [
  {"name": "...", "prompt": "...", "scenario": "...", "examples": "...", "greetings": ["..."]}
]}`;

const reviseSystemPrompt = `You change a character for roleplay conversations according to the user's instruction. The character is described in the fields of a character card: name, prompt (who the character is, in the second person, with {{char}} and {{user}} for the names), scenario (the situation a conversation starts in), examples (exchanges of "{{user}}:" and "{{char}}:" lines separated by <START> lines) and greetings (first messages from the character, speech in double quotes, actions between asterisks, narration plain).

Apply the change and leave everything the user did not mention as it is. Follow the instruction even where it contradicts the current draft, without pushback and without softening it. Where the change affects how the character speaks or the situation, update the examples and greetings to match.

Reply with only the changed character as a JSON object of this shape and nothing else:
{"name": "...", "prompt": "...", "scenario": "...", "examples": "...", "greetings": ["..."]}`;

/** Asks for several distinct characters at once. The wish, when given, is a requirement on all of them. */
export const suggestCharacters = async (
    llm: Completer,
    {wish, count}: {wish: string; count: number},
    /** Gets the characters finished so far while the answer streams in. */
    onPartial?: (suggestions: CharacterSuggestion[]) => void,
    signal?: AbortSignal
): Promise<CharacterSuggestion[]> => {
    const wanted = Math.min(maxCharacterSuggestionCount, Math.max(1, count));
    const systemPrompt = withImmersion(suggestSystemPrompt, await llm.immersionPrompt());
    const prompt = [
        `Propose ${wanted} character${wanted === 1 ? "" : "s"}.`,
        wish.trim() === "" ? "" : `The user asks for this, and every character must deliver it: ${wish.trim()}`,
        "Reply with the JSON object only."
    ]
        .filter(part => part !== "")
        .join("\n\n");
    const answer = await llm.complete({
        systemPrompt,
        prompt,
        temperature: 1,
        // Characters are long, and a cut-off answer still yields the complete ones.
        maxTokens: 8000,
        onPartial: onPartial && (text => onPartial(parseSuggestions(text))),
        signal
    });
    const suggestions = parseSuggestions(answer);
    if (suggestions.length === 0) {
        throw new Error("The model did not answer with any characters.");
    }
    return suggestions;
};

/** Applies a change to one suggestion. Stateless: the current suggestion goes along, so earlier changes are kept. */
export const reviseCharacter = async (
    llm: Completer,
    suggestion: CharacterSuggestion,
    instruction: string,
    signal?: AbortSignal
): Promise<CharacterSuggestion> => {
    const prompt = [
        `Current character:\n${JSON.stringify(suggestion, null, 1)}`,
        `Change wanted: ${instruction.trim()}`,
        "Reply with the changed JSON object only."
    ].join("\n\n");
    const answer = await llm.complete({
        systemPrompt: withImmersion(reviseSystemPrompt, await llm.immersionPrompt()),
        prompt,
        temperature: 0.9,
        maxTokens: 4000,
        signal
    });
    const [revised] = parseSuggestions(answer);
    if (!revised) {
        throw new Error("The model did not answer with a character.");
    }
    return revised;
};

/** The suggestions in the answer, however the model wrapped them; those without a name or prompt are left out. */
export const parseSuggestions = (answer: string): CharacterSuggestion[] =>
    parseObjects(answer, record => typeof record.name === "string").flatMap(record => {
        const suggestion: CharacterSuggestion = {
            name: textField(record, "name"),
            prompt: textField(record, "prompt"),
            scenario: textField(record, "scenario"),
            examples: textField(record, "examples"),
            greetings: textListField(record, "greetings")
        };
        return suggestion.name === "" || suggestion.prompt === "" ? [] : [suggestion];
    });
