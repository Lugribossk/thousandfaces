import {describe, expect, it} from "vitest";

import {continueInstruction, joinContinuation} from "../../src/prompt/continuation.ts";

describe("continueInstruction", () => {
    it("names the character and asks for only the continuation", () => {
        const instruction = continueInstruction("Perseus");

        expect(instruction).toContain("Perseus's reply so far");
        expect(instruction).toContain("Reply with only the continuation");
    });
});

describe("joinContinuation", () => {
    it.each([
        ["She was chained to the rock when I", "looked up.", "She was chained to the rock when I looked up."],
        ["She was chained to the rock when I ", "looked up.", "She was chained to the rock when I looked up."],
        ["The fire cracks.", "Somewhere a dog barks.", "The fire cracks. Somewhere a dog barks."],
        ["The fire cracks", ", and dies.", "The fire cracks, and dies."],
        ['"Sit', '," he says.', '"Sit," he says.'],
        ["The fire cracks.", "   Somewhere a dog barks.", "The fire cracks. Somewhere a dog barks."],
        ["The fire cracks. ", "\n\nLater, the road.", "The fire cracks.\n\nLater, the road."],
        ["", "Start.", "Start."],
        ["Whole.", "", "Whole."]
    ])("joins %j and %j", (content, continuation, expected) => {
        expect(joinContinuation(content, continuation)).toBe(expected);
    });
});
