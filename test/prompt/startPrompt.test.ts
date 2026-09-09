import {describe, expect, it} from "vitest";

import {composeStartPrompt} from "../../src/prompt/startPrompt.ts";

describe("composeStartPrompt", () => {
    it("puts the snippets between the framing and the character, labelling scenario and examples", () => {
        expect(
            composeStartPrompt({
                systemPrompt: "Roleplay.",
                characterPrompt: "Perseus is a hero.",
                persona: "A traveller.",
                scenario: "A beach.",
                examples: "<START>\n{{char}}: Hail."
            })
        ).toBe(
            "Roleplay.\n\nPerseus is a hero.\n\n" +
                "About {{user}}, whom the user plays:\nA traveller.\n\nScenario: A beach.\n\n" +
                "Example dialogue:\n<START>\n{{char}}: Hail."
        );
    });

    it("leaves out empty and blank parts", () => {
        expect(
            composeStartPrompt({
                systemPrompt: "",
                characterPrompt: " Perseus. ",
                persona: "",
                scenario: " ",
                examples: ""
            })
        ).toBe("Perseus.");
    });
});
