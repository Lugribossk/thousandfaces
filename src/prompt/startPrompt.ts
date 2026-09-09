import {personaPromptPart} from "./personas.ts";

type StartPromptParts = {
    /** The model profile's roleplay framing. */
    systemPrompt: string;
    /** The texts of the prompt snippets switched on, in their sort order. */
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
    characterPrompt,
    persona,
    scenario,
    examples
}: StartPromptParts): string =>
    [
        systemPrompt,
        characterPrompt,
        personaPromptPart(persona),
        scenario.trim() === "" ? "" : `Scenario: ${scenario}`,
        examples.trim() === "" ? "" : `Example dialogue:\n${examples}`
    ]
        .map(part => part.trim())
        .filter(part => part !== "")
        .join("\n\n");
