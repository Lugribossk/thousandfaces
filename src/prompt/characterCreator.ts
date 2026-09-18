import {clamp} from "es-toolkit";

import {parseObjects, textField, textListField} from "../llm/jsonAnswer.ts";

import type {Completer, CompletionImage} from "./Completer.ts";
import {
    reviseCharacterPrompt,
    reviseCharacterRequest,
    suggestCharactersFromImagePrompt,
    suggestCharactersPrompt,
    suggestCharactersRequest,
    withFieldsLanguage,
    withImmersion
} from "./promptTexts.ts";

/** A suggested character, shaped like the fields of the character form. */
export type CharacterSuggestion = {
    name: string;
    prompt: string;
    scenario: string;
    examples: string;
    greetings: string[];
};

/** A picture picked for a suggestion, in memory until a suggestion is taken and it can be stored. */
export type SuggestionImage = CompletionImage & {name: string};

export const maxCharacterSuggestionCount = 5;

/**
 * Asks for several distinct characters at once. The wish, when given, is a requirement on all of them. With a picture,
 * they all get its look and differ inside; the picture is sent to the model, not stored.
 */
export const suggestCharacters = async (
    llm: Completer,
    {wish, count, language, image}: {wish: string; count: number; language: string; image?: SuggestionImage},
    /** Gets the characters finished so far while the answer streams in. */
    onPartial?: (suggestions: CharacterSuggestion[]) => void,
    signal?: AbortSignal
): Promise<CharacterSuggestion[]> => {
    const wanted = clamp(count, 1, maxCharacterSuggestionCount);
    const instructions = image ? suggestCharactersFromImagePrompt : suggestCharactersPrompt;
    const answer = await llm.complete({
        systemPrompt: withImmersion(withFieldsLanguage(instructions, language), await llm.immersionPrompt()),
        prompt: suggestCharactersRequest(wanted, wish),
        images: image && [{data: image.data, mimeType: image.mimeType}],
        temperature: 1,
        // Characters are long, and a cut-off answer still yields the complete ones.
        maxTokens: 8000,
        onPartial: onPartial && (text => onPartial(parseSuggestions(text))),
        signal
    });
    const suggestions = parseSuggestions(answer);
    if (suggestions.length === 0) {
        throw new Error(refusalReason(answer) ?? "The model did not answer with any characters.");
    }
    return suggestions;
};

/** Applies a change to one suggestion. Stateless: the current suggestion goes along, so earlier changes are kept. */
export const reviseCharacter = async (
    llm: Completer,
    suggestion: CharacterSuggestion,
    instruction: string,
    language: string,
    signal?: AbortSignal
): Promise<CharacterSuggestion> => {
    const answer = await llm.complete({
        systemPrompt: withImmersion(withFieldsLanguage(reviseCharacterPrompt, language), await llm.immersionPrompt()),
        prompt: reviseCharacterRequest(JSON.stringify(suggestion, null, 1), instruction),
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

/**
 * The model's own refusal, when it declines to build characters from the picture. Only checked after parsing found no
 * suggestions, so an answer that happens to carry the key is not mistaken for a refusal.
 */
export const refusalReason = (answer: string): string | undefined => {
    const [record] = parseObjects(answer, candidate => typeof candidate.refuse === "string");
    return record ? textField(record, "refuse") || undefined : undefined;
};
