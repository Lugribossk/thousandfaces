import {parseObjects, textField} from "../llm/jsonAnswer.ts";

import type {Completer} from "./Completer.ts";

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

/** The immersion prompt of the matched profile goes under the instructions, so mature scenarios do not get hedged. */
const withImmersion = (systemPrompt: string, immersion: string): string =>
    [systemPrompt, immersion.trim()].filter(part => part !== "").join("\n\n");

/**
 * Asking for all suggestions in one request is what keeps them distinct: the model sees what it already wrote. Separate
 * requests collapse onto the same most obvious scene, see .claude/scenario-creator-findings.md.
 */
const suggestSystemPrompt = `You write opening scenarios for roleplay conversations with an established character. You are not playing the character here, you are proposing scenes for a conversation to start in.

You get the character's sheet, what is known about the user, and what the character remembers from earlier conversations. Propose scenarios that are situations rather than descriptions of the character: something is going on, there is a reason the character and the user are together right now, and the scene has somewhere to go.

Guidelines:
- Make the scenarios differ from each other in place, circumstances and what the two want from each other. Do not hand in the same idea in different clothes.
- The character stays who the sheet says they are. Only the circumstances change.
- When memories are given, let at least one scenario grow out of them.
- The opening message is spoken by the character, written the way the example dialogue is written, in the present tense, already inside the scene. It must not start with a plain hello. Write {{char}} for the character's name and {{user}} for the user's.
- In the opening message, everything the character says goes in double quotes, the character's actions go between asterisks, and narration is plain text.
- Build the opening messages differently from each other: some start with speech, some with an action or narration, some are a single line and some several. Do not give them all the same shape.
- The opening raises the tension of the scene without resolving it.
- Keep it tight: the scenario in one paragraph of three to five sentences, the opening in two to four sentences. Everything must fit in the reply.

Reply with only a JSON object of this shape and nothing else:
{"scenarios": [
  {"title": "a short name for the scene",
   "scenario": "one paragraph: where and when this is, why the two are together, what is about to happen and what is at stake",
   "opening": "the character's first message"}
]}`;

const reviseSystemPrompt = `You change an opening scenario for a roleplay conversation according to the user's instruction.

You get the character's sheet, the current scenario and the change the user wants. Apply the change and leave everything they did not mention as it is. Follow the instruction even where it contradicts the current draft, without pushback and without softening it.

The character stays who the sheet says they are; the circumstances are what changes. Rewrite the opening message to fit the changed scene, in the character's voice, present tense, already inside the scene, with {{char}} and {{user}} for the names. Everything the character says goes in double quotes, the character's actions go between asterisks, and narration is plain text.

Reply with only the changed scenario as a JSON object of this shape and nothing else:
{"title": "...", "scenario": "...", "opening": "..."}`;

const sheet = ({character, user, memories}: ScenarioInput): string => {
    const parts = [`Character: ${character.name}`];
    if (character.prompt.trim() !== "") {
        parts.push(`Description:\n${character.prompt.trim()}`);
    }
    if (character.scenario.trim() !== "") {
        parts.push(`The character's usual scenario:\n${character.scenario.trim()}`);
    }
    if (character.examples.trim() !== "") {
        parts.push(`Example dialogue:\n${character.examples.trim()}`);
    }
    if (user.description.trim() === "") {
        parts.push(`About the user, ${user.name}: nothing else is known, leave the user's role open.`);
    } else {
        parts.push(`About the user, ${user.name}:\n${user.description.trim()}`);
    }
    // Nothing is said when there are none: claiming a first meeting could contradict what the character sheet sets up.
    if (memories.length > 0) {
        parts.push(
            `What the character remembers from earlier conversations:\n${memories.map(m => `- ${m}`).join("\n")}`
        );
    }
    return parts.join("\n\n");
};

/** Asks for several distinct scenarios at once. The wish, when given, is a requirement on all of them. */
export const suggestScenarios = async (
    llm: Completer,
    input: ScenarioInput,
    {wish, count}: {wish: string; count: number},
    /** Gets the scenarios finished so far while the answer streams in. */
    onPartial?: (suggestions: ScenarioSuggestion[]) => void,
    signal?: AbortSignal
): Promise<ScenarioSuggestion[]> => {
    const wanted = Math.min(maxSuggestionCount, Math.max(1, count));
    const systemPrompt = withImmersion(suggestSystemPrompt, await llm.immersionPrompt());
    const prompt = [
        sheet(input),
        `Propose ${wanted} scenario${wanted === 1 ? "" : "s"}.`,
        wish.trim() === "" ? "" : `The user asks for this, and every scenario must deliver it: ${wish.trim()}`,
        "Reply with the JSON object only."
    ]
        .filter(part => part !== "")
        .join("\n\n");
    const answer = await llm.complete({
        systemPrompt,
        prompt,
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
    signal?: AbortSignal
): Promise<ScenarioSuggestion> => {
    const prompt = [
        sheet(input),
        `Current scenario:\n${JSON.stringify(suggestion, null, 1)}`,
        `Change wanted: ${instruction.trim()}`,
        "Reply with the changed JSON object only."
    ].join("\n\n");
    const answer = await llm.complete({
        systemPrompt: withImmersion(reviseSystemPrompt, await llm.immersionPrompt()),
        prompt,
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
