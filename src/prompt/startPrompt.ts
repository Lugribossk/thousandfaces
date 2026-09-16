import {examplesPart, personaPart, scenarioPart, writeInLanguage} from "./promptTexts.ts";

type StartPromptParts = {
    /** The model profile's roleplay framing. */
    systemPrompt: string;
    /** The BCP 47 code of the language the replies are written in. */
    language: string;
    /** The texts of the prompt snippets switched on, in their sort order. */
    snippets: string[];
    characterPrompt: string;
    /** The persona's description, possibly edited for this conversation. */
    persona: string;
    scenario: string;
    examples: string;
};

/**
 * The conversation's frozen prompt from the parts the new conversation screen collects: framing and writing rules first,
 * then who and where. Empty parts are left out so the prompt has no dangling labels.
 */
export const composeStartPrompt = ({
    systemPrompt,
    language,
    snippets,
    characterPrompt,
    persona,
    scenario,
    examples
}: StartPromptParts): string =>
    [
        systemPrompt,
        writeInLanguage(language) ?? "",
        ...snippets,
        characterPrompt,
        personaPart(persona),
        scenarioPart(scenario),
        examplesPart(examples)
    ]
        .map(part => part.trim())
        .filter(part => part !== "")
        .join("\n\n");

/** The conversation's frozen reminder from the snippets that go at the end, empty when none is on. */
export const composeReminder = (snippets: string[]): string =>
    snippets
        .map(part => part.trim())
        .filter(part => part !== "")
        .join("\n\n");
