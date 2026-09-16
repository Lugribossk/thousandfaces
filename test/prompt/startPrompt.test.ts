import {describe, expect, it} from "vitest";

import {composeReminder, composeStartPrompt} from "../../src/prompt/startPrompt.ts";

describe("composeStartPrompt", () => {
    it("puts the language and snippets between the framing and the character, labelling scenario and examples", () => {
        expect(
            composeStartPrompt({
                systemPrompt: "Roleplay.",
                language: "fr",
                snippets: ["No echo.", "Own agenda."],
                characterPrompt: "Perseus is a hero.",
                persona: "A traveller.",
                scenario: "A beach.",
                examples: "<START>\n{{char}}: Hail."
            })
        ).toBe(
            "Roleplay.\n\nWrite in French.\n\nNo echo.\n\nOwn agenda.\n\nPerseus is a hero.\n\n" +
                "About {{user}}, whom the user plays:\nA traveller.\n\nScenario: A beach.\n\n" +
                "Example dialogue:\n<START>\n{{char}}: Hail."
        );
    });

    it("leaves out empty and blank parts", () => {
        expect(
            composeStartPrompt({
                systemPrompt: "",
                language: "en",
                snippets: [],
                characterPrompt: " Perseus. ",
                persona: "",
                scenario: " ",
                examples: ""
            })
        ).toBe("Perseus.");
    });
});

describe("composeReminder", () => {
    it("joins the snippets and is empty without any", () => {
        expect(composeReminder([" [Stay in character.] ", "", "[Move on.]"])).toBe(
            "[Stay in character.]\n\n[Move on.]"
        );
        expect(composeReminder([])).toBe("");
    });
});
