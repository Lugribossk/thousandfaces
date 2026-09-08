import {describe, expect, it} from "vitest";

import {type LoreCandidate, lorePrompt, loreTokenBudget, selectLore} from "../../src/prompt/lore.ts";

const entry = (overrides: Partial<LoreCandidate>): LoreCandidate => ({
    keys: [],
    secondaryKeys: [],
    selectiveLogic: "and_any",
    content: "Some lore.",
    constant: 0,
    useRegex: 0,
    order: 100,
    ...overrides
});

describe("selectLore", () => {
    it("activates constant entries and those whose keyword appears, case-insensitively", () => {
        const entries = [
            entry({content: "Always.", constant: 1}),
            entry({content: "Gorgon lore.", keys: ["Gorgon", "Medusa"]}),
            entry({content: "Argos lore.", keys: ["Argos"]})
        ];

        expect(selectLore(entries, "Tell me about the gorgon.")).toEqual(["Always.", "Gorgon lore."]);
        expect(selectLore(entries, "Hello.")).toEqual(["Always."]);
    });

    it("applies the secondary keyword logic", () => {
        const scanned = "The shield and the Gorgon.";
        const withLogic = (selectiveLogic: LoreCandidate["selectiveLogic"], secondaryKeys: string[]) =>
            selectLore([entry({keys: ["Gorgon"], secondaryKeys, selectiveLogic})], scanned).length === 1;

        expect(withLogic("and_any", ["shield", "sword"])).toBe(true);
        expect(withLogic("and_any", ["sword"])).toBe(false);
        expect(withLogic("and_all", ["shield", "Gorgon"])).toBe(true);
        expect(withLogic("and_all", ["shield", "sword"])).toBe(false);
        expect(withLogic("not_any", ["sword"])).toBe(true);
        expect(withLogic("not_any", ["shield"])).toBe(false);
        expect(withLogic("not_all", ["shield", "sword"])).toBe(true);
        expect(withLogic("not_all", ["shield", "Gorgon"])).toBe(false);
    });

    it("matches regex keys in both spellings and ignores broken ones", () => {
        expect(selectLore([entry({keys: ["/gorg\\w+/"], useRegex: 1})], "The Gorgons.")).toHaveLength(1);
        expect(selectLore([entry({keys: ["gorg\\w+"], useRegex: 1})], "The Gorgons.")).toHaveLength(1);
        expect(selectLore([entry({keys: ["("], useRegex: 1})], "(")).toHaveLength(0);
    });

    it("orders by order ascending and drops the lowest orders when over budget", () => {
        // Exactly the budget on its own, so it cannot fit beside the two short ones that outrank it.
        const long = "x".repeat(loreTokenBudget * 4);
        const entries = [
            entry({content: "Last.", constant: 1, order: 200}),
            entry({content: long, constant: 1, order: 50}),
            entry({content: "First.", constant: 1, order: 100})
        ];

        expect(selectLore(entries, "")).toEqual(["First.", "Last."]);
    });

    it("skips entries without content", () => {
        expect(selectLore([entry({content: "  ", constant: 1})], "")).toEqual([]);
    });
});

describe("lorePrompt", () => {
    it("is nothing without entries and a headed list with them", () => {
        expect(lorePrompt([])).toBeUndefined();
        expect(lorePrompt(["A.", "B."])).toBe("Background on the world and its people:\n\nA.\n\nB.");
    });
});
