import {describe, expect, it} from "vitest";

import {parseSuggestions} from "../../src/prompt/scenarioCreator.ts";

const suggestion = (title: string) => ({
    title,
    scenario: "At a shrine, something is happening.",
    opening: '*{{char}} looks up.* "You again."'
});

describe("parseSuggestions", () => {
    it("reads the scenarios array out of a fenced answer with prose around it", () => {
        const answer = `Here you go:\n\`\`\`json\n${JSON.stringify({scenarios: [suggestion("One"), suggestion("Two")]})}\n\`\`\``;

        expect(parseSuggestions(answer).map(s => s.title)).toEqual(["One", "Two"]);
    });

    it("accepts a single bare scenario and a bare array", () => {
        expect(parseSuggestions(JSON.stringify(suggestion("Solo")))).toHaveLength(1);
        expect(parseSuggestions(JSON.stringify([suggestion("A"), suggestion("B")]))).toHaveLength(2);
    });

    it("salvages the complete scenarios from an answer that was cut off", () => {
        const full = JSON.stringify({scenarios: [suggestion("One"), suggestion("Two"), suggestion("Three")]});
        const cutOff = full.slice(0, full.lastIndexOf('"opening"') + 20);

        expect(parseSuggestions(cutOff).map(s => s.title)).toEqual(["One", "Two"]);
    });

    it("ignores brackets inside strings when matching", () => {
        const tricky = {scenarios: [{...suggestion("Braces"), scenario: 'He says "{not} [json]" and leaves.'}]};

        expect(parseSuggestions(JSON.stringify(tricky))[0]!.scenario).toBe('He says "{not} [json]" and leaves.');
    });

    it("drops scenarios missing the essentials and ignores extra fields", () => {
        const answer = JSON.stringify({
            scenarios: [
                {title: "No opening", scenario: "x"},
                {...suggestion("Fine"), setting: "Left over from another shape"}
            ]
        });

        expect(parseSuggestions(answer)).toEqual([suggestion("Fine")]);
    });

    it("returns nothing for an answer without JSON", () => {
        expect(parseSuggestions("I cannot do that.")).toEqual([]);
    });
});
