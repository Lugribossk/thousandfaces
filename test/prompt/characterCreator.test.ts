import {describe, expect, it} from "vitest";

import type {Completer, Completion} from "../../src/prompt/Completer.ts";
import {
    drawCharacterSeeds,
    parseSuggestions,
    refusalReason,
    suggestCharacters,
    type SuggestionImage
} from "../../src/prompt/characterCreator.ts";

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

describe("drawCharacterSeeds", () => {
    it("draws a genre and a relationship without repeats in the batch", () => {
        const seeds = drawCharacterSeeds(5, false);

        expect(seeds).toHaveLength(5);
        expect(new Set(seeds.map(seed => seed.genre)).size).toBe(5);
        expect(new Set(seeds.map(seed => seed.relationship)).size).toBe(5);
    });

    it("leaves out the genre for a picture", () => {
        const [seed] = drawCharacterSeeds(1, true);

        expect(seed).toEqual({relationship: expect.any(String), nameInitial: expect.any(String)});
    });
});

describe("refusalReason", () => {
    it("reads the model's refusal sentence", () => {
        expect(refusalReason('{"refuse": "The person does not clearly read as an adult."}')).toBe(
            "The person does not clearly read as an adult."
        );
    });

    it("has nothing for an answer with characters or without a refusal", () => {
        expect(refusalReason(JSON.stringify({characters: [suggestion("Ada")]}))).toBeUndefined();
        expect(refusalReason("I would rather not.")).toBeUndefined();
    });
});

describe("suggestCharacters", () => {
    const image: SuggestionImage = {name: "portrait.png", data: new Uint8Array([1, 2, 3]), mimeType: "image/png"};

    const fakeCompleter = (answer: string): Completer & {completions: Completion[]} => {
        const completions: Completion[] = [];
        return {
            completions,
            complete: completion => {
                completions.push(completion);
                return Promise.resolve(answer);
            },
            immersionPrompt: () => Promise.resolve("Stay in it.")
        };
    };

    it("sends no picture without one", async () => {
        const llm = fakeCompleter(JSON.stringify({characters: [suggestion("Ada")]}));

        const found = await suggestCharacters(llm, {wish: "", count: 2, language: "en"});

        expect(found).toEqual([suggestion("Ada")]);
        expect(llm.completions[0]!.images).toBeUndefined();
        expect(llm.completions[0]!.systemPrompt).not.toContain("picture");
    });

    it("sends the picture along with the completion", async () => {
        const llm = fakeCompleter(JSON.stringify({characters: [suggestion("Ada")]}));

        const found = await suggestCharacters(llm, {image, wish: "", count: 2, language: "en"});

        expect(found).toEqual([suggestion("Ada")]);
        expect(llm.completions[0]!.images).toEqual([{data: image.data, mimeType: "image/png"}]);
        expect(llm.completions[0]!.systemPrompt).toContain("picture");
    });

    it("asks with one starting point per character and rules out the earlier names", async () => {
        const llm = fakeCompleter(JSON.stringify({characters: [suggestion("Ada")]}));

        await suggestCharacters(llm, {wish: "", count: 3, language: "en", earlierNames: ["Silas Vane", "Elara"]});

        const prompt = llm.completions[0]!.prompt;
        expect(prompt).toContain("1. ");
        expect(prompt).toContain("3. ");
        expect(prompt).not.toContain("4. ");
        expect(prompt).toContain("Silas Vane, Elara");
    });

    it("tells the model about the persona only when it has a description", async () => {
        const llm = fakeCompleter(JSON.stringify({characters: [suggestion("Ada")]}));

        await suggestCharacters(llm, {wish: "", count: 1, language: "en", persona: "A night-shift nurse."});
        await suggestCharacters(llm, {wish: "", count: 1, language: "en", persona: " "});

        expect(llm.completions[0]!.prompt).toContain("A night-shift nurse.");
        expect(llm.completions[1]!.prompt).not.toContain("About the user");
    });

    it("asks without starting points when the seeds are off", async () => {
        const llm = fakeCompleter(JSON.stringify({characters: [suggestion("Ada")]}));

        await suggestCharacters(llm, {wish: "", count: 3, language: "en", seeds: false});

        expect(llm.completions[0]!.prompt).not.toContain("Starting points");
    });

    it("throws the model's own refusal when it will not build characters from the picture", async () => {
        const llm = fakeCompleter('{"refuse": "The person does not clearly read as an adult."}');

        await expect(suggestCharacters(llm, {image, wish: "", count: 1, language: "en"})).rejects.toThrow(
            "The person does not clearly read as an adult."
        );
    });
});
