import {describe, expect, it} from "vitest";

import {
    continueInstruction,
    lorePrompt,
    memoriesPrompt,
    rewriteInstruction,
    scenarioSheet
} from "../../src/prompt/promptTexts.ts";

describe("lorePrompt and memoriesPrompt", () => {
    it("are nothing without entries and a headed list with them", () => {
        expect(lorePrompt([])).toBeUndefined();
        expect(lorePrompt(["A.", "B."])).toBe("Background on the world and its people:\n\nA.\n\nB.");
        expect(memoriesPrompt([])).toBeUndefined();
        expect(memoriesPrompt(["A.", "B."])).toBe("What {{char}} remembers from earlier:\n- A.\n- B.");
    });
});

describe("continueInstruction", () => {
    it("names the character and asks for only the continuation", () => {
        const instruction = continueInstruction("Perseus");

        expect(instruction).toContain("Perseus's reply so far");
        expect(instruction).toContain("Reply with only the continuation");
    });
});

describe("rewriteInstruction", () => {
    it("passes a direction through", () => {
        const instruction = rewriteInstruction("Perseus", "make it shorter");

        expect(instruction).toContain("The last message above is the current draft of Perseus's reply.");
        expect(instruction).toContain("Rewrite it following this direction: make it shorter");
        expect(instruction).toContain("Reply with only the rewritten message");
    });

    it("asks for a substantially different approach without a direction", () => {
        for (const direction of ["", "   "]) {
            expect(rewriteInstruction("Perseus", direction)).toContain("substantially different approach");
            expect(rewriteInstruction("Perseus", direction)).not.toContain("following this direction");
        }
    });
});

describe("scenarioSheet", () => {
    it("leaves out empty fields and leaves the user's role open without a description", () => {
        const sheet = scenarioSheet({
            character: {name: "Perseus", prompt: "A hero.", scenario: "", examples: ""},
            user: {name: "Danaë", description: ""},
            memories: []
        });

        expect(sheet).toBe(
            "Character: Perseus\n\nDescription:\nA hero.\n\n" +
                "About the user, Danaë: nothing else is known, leave the user's role open."
        );
    });
});
