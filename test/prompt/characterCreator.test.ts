import {describe, expect, it} from "vitest";

import {parseSuggestions} from "../../src/prompt/characterCreator.ts";

const suggestion = (name: string) => ({
    name,
    prompt: "You are someone.",
    scenario: "Somewhere.",
    examples: "<START>\n{{user}}: Hi\n{{char}}: Hm.",
    greetings: ['"Well?"', "*Looks up.*"]
});

describe("parseSuggestions", () => {
    it("reads the characters array and their greetings", () => {
        const answer = JSON.stringify({characters: [suggestion("Ada"), suggestion("Bo")]});

        expect(parseSuggestions(answer)).toEqual([suggestion("Ada"), suggestion("Bo")]);
    });

    it("drops characters without a name or prompt and tolerates missing greetings", () => {
        const answer = JSON.stringify({
            characters: [
                {name: "Nameless prompt", scenario: "x"},
                {...suggestion("Cy"), greetings: "not a list"}
            ]
        });

        expect(parseSuggestions(answer)).toEqual([{...suggestion("Cy"), greetings: []}]);
    });

    it("salvages the complete characters from an answer that was cut off", () => {
        const full = JSON.stringify({characters: [suggestion("One"), suggestion("Two"), suggestion("Three")]});
        const cutOff = full.slice(0, full.lastIndexOf('"greetings"') + 15);

        expect(parseSuggestions(cutOff).map(s => s.name)).toEqual(["One", "Two"]);
    });
});
