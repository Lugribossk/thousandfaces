import type {Llm} from "./Llm.ts";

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
    /** What the character remembers from earlier conversations, for suggestions that build on shared history. */
    memories: string[];
};

export const maxSuggestionCount = 5;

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

const sheet = ({character, memories}: ScenarioInput): string => {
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
    parts.push("About the user: nothing is known, leave the user's role open.");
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
    llm: Llm,
    input: ScenarioInput,
    {wish, count}: {wish: string; count: number},
    signal?: AbortSignal
): Promise<ScenarioSuggestion[]> => {
    const wanted = Math.min(maxSuggestionCount, Math.max(1, count));
    const prompt = [
        sheet(input),
        `Propose ${wanted} scenario${wanted === 1 ? "" : "s"}.`,
        wish.trim() === "" ? "" : `The user asks for this, and every scenario must deliver it: ${wish.trim()}`,
        "Reply with the JSON object only."
    ]
        .filter(part => part !== "")
        .join("\n\n");
    const answer = await llm.complete({
        systemPrompt: suggestSystemPrompt,
        prompt,
        temperature: 1,
        // Room for five full scenarios, and a cut-off answer still yields the complete ones.
        maxTokens: 4000,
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
    llm: Llm,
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
        systemPrompt: reviseSystemPrompt,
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

/**
 * Reads the suggestions out of whatever the model answered: a {"scenarios": [...]} object, a bare array, a single one, or
 * the complete objects in a reply that was cut off. Fences and prose around the JSON are ignored.
 */
export const parseSuggestions = (answer: string): ScenarioSuggestion[] => {
    // Whichever bracket comes first is the outer structure: a bare array starts with [ before any object's {.
    const objectAt = answer.indexOf("{");
    const arrayAt = answer.indexOf("[");
    const arrayFirst = arrayAt !== -1 && (objectAt === -1 || arrayAt < objectAt);
    const outer = arrayFirst ? sliceBalanced(answer, "[", "]") : sliceBalanced(answer, "{", "}");
    if (outer !== undefined) {
        const parsed = tryParse(outer);
        if (Array.isArray(parsed)) {
            return cleanAll(parsed);
        }
        if (parsed && Array.isArray(parsed.scenarios)) {
            return cleanAll(parsed.scenarios);
        }
        if (parsed && typeof parsed.title === "string") {
            return cleanAll([parsed]);
        }
    }
    return cleanAll(salvageObjects(answer));
};

const tryParse = (json: string): Record<string, unknown> | unknown[] | undefined => {
    try {
        const parsed: unknown = JSON.parse(json);
        return typeof parsed === "object" && parsed !== null
            ? (parsed as Record<string, unknown> | unknown[])
            : undefined;
    } catch {
        return undefined;
    }
};

/**
 * The text from the first opening bracket to its matching close, skipping brackets inside strings. Undefined when the
 * bracket is never closed, as in a cut-off reply.
 */
const sliceBalanced = (text: string, open: string, close: string): string | undefined => {
    const start = text.indexOf(open);
    if (start === -1) {
        return undefined;
    }
    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
        const char = text[i];
        if (inString) {
            if (char === "\\") {
                i++;
            } else if (char === '"') {
                inString = false;
            }
        } else if (char === '"') {
            inString = true;
        } else if (char === open) {
            depth++;
        } else if (char === close) {
            depth--;
            if (depth === 0) {
                return text.slice(start, i + 1);
            }
        }
    }
    return undefined;
};

/** Every complete scenario object in the text, for replies cut off partway through the array. */
const salvageObjects = (text: string): unknown[] => {
    const objects: unknown[] = [];
    let rest = text;
    // A scenario object never contains another object, so the innermost ones are what we want.
    for (let guard = 0; guard < 50; guard++) {
        const start = rest.indexOf("{");
        if (start === -1) {
            break;
        }
        const slice = sliceBalanced(rest.slice(start), "{", "}");
        const parsed = slice === undefined ? undefined : tryParse(slice);
        if (slice !== undefined && parsed && !Array.isArray(parsed) && typeof parsed.title === "string") {
            objects.push(parsed);
            rest = rest.slice(start + slice.length);
        } else {
            // The wrapper object, an unclosed one or something malformed: step inside it rather than past it.
            rest = rest.slice(start + 1);
        }
    }
    return objects;
};

const cleanAll = (items: unknown[]): ScenarioSuggestion[] =>
    items.flatMap(item => {
        if (typeof item !== "object" || item === null) {
            return [];
        }
        const record = item as Record<string, unknown>;
        const text = (field: string): string => (typeof record[field] === "string" ? (record[field] as string) : "");
        const suggestion: ScenarioSuggestion = {
            title: text("title").trim(),
            scenario: text("scenario").trim(),
            opening: text("opening").trim()
        };
        return suggestion.title === "" || suggestion.scenario === "" || suggestion.opening === "" ? [] : [suggestion];
    });
