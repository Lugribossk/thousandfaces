import {clamp} from "es-toolkit";

import {parseObjects, textField} from "../llm/jsonAnswer.ts";

import type {Completer} from "./Completer.ts";
import {
    reviseScenarioPrompt,
    reviseScenarioRequest,
    scenarioSheet,
    suggestScenariosPrompt,
    suggestScenariosRequest,
    withFieldsLanguage,
    withImmersion
} from "./promptTexts.ts";

/**
 * A suggested opening scenario, shaped like the fields of a character card: the scenario is a paragraph of prose and the
 * opening is the character's first message, in its voice. The title becomes the conversation's name.
 */
export type ScenarioSuggestion = {
    title: string;
    scenario: string;
    opening: string;
};

export type ScenarioCharacter = {
    name: string;
    prompt: string;
    scenario: string;
    examples: string;
};

export type ScenarioInput = {
    character: ScenarioCharacter;
    /** The persona the user plays, so the scenes fit who they are. An empty description leaves the user's role open. */
    user: {name: string; description: string};
    /** What the character remembers from earlier conversations, for suggestions that build on shared history. */
    memories: string[];
};

export const maxSuggestionCount = 5;

/** Asks for several distinct scenarios at once. The wish, when given, is a requirement on all of them. */
export const suggestScenarios = async (
    llm: Completer,
    input: ScenarioInput,
    {wish, count, language}: {wish: string; count: number; language: string},
    /** Gets the scenarios finished so far while the answer streams in. */
    onPartial?: (suggestions: ScenarioSuggestion[]) => void,
    signal?: AbortSignal
): Promise<ScenarioSuggestion[]> => {
    const wanted = clamp(count, 1, maxSuggestionCount);
    const answer = await llm.complete({
        systemPrompt: withImmersion(withFieldsLanguage(suggestScenariosPrompt, language), await llm.immersionPrompt()),
        prompt: `${scenarioSheet(input)}\n\n${suggestScenariosRequest(wanted, wish)}`,
        temperature: 1,
        // Room for five full scenarios, and a cut-off answer still yields the complete ones.
        maxTokens: 4000,
        onPartial: onPartial && (text => onPartial(parseSuggestions(text))),
        signal
    });
    const suggestions = parseSuggestions(answer);
    if (suggestions.length === 0) {
        throw new Error("The model did not answer with any scenarios.");
    }
    return suggestions;
};

/** Applies a change to one suggestion. Stateless: the current suggestion goes along, so earlier changes are kept. */
export const reviseScenario = async (
    llm: Completer,
    input: ScenarioInput,
    suggestion: ScenarioSuggestion,
    instruction: string,
    language: string,
    signal?: AbortSignal
): Promise<ScenarioSuggestion> => {
    const answer = await llm.complete({
        systemPrompt: withImmersion(withFieldsLanguage(reviseScenarioPrompt, language), await llm.immersionPrompt()),
        prompt: `${scenarioSheet(input)}\n\n${reviseScenarioRequest(JSON.stringify(suggestion, null, 1), instruction)}`,
        temperature: 0.9,
        maxTokens: 2000,
        signal
    });
    const [revised] = parseSuggestions(answer);
    if (!revised) {
        throw new Error("The model did not answer with a scenario.");
    }
    return revised;
};

/** The suggestions in the answer, however the model wrapped them; those missing a field are left out. */
export const parseSuggestions = (answer: string): ScenarioSuggestion[] =>
    parseObjects(answer, record => typeof record.title === "string").flatMap(record => {
        const suggestion: ScenarioSuggestion = {
            title: textField(record, "title"),
            scenario: textField(record, "scenario"),
            opening: textField(record, "opening")
        };
        return suggestion.title === "" || suggestion.scenario === "" || suggestion.opening === "" ? [] : [suggestion];
    });
