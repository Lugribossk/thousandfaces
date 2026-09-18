import {describe, expect, it} from "vitest";

import {calibrateCharsPerToken, estimateTextTokens, formatTokens} from "../../src/llm/textTokens.ts";

describe("estimateTextTokens", () => {
    it("divides by the ratio and rounds up", () => {
        expect(estimateTextTokens("abcdefgh")).toBe(2);
        expect(estimateTextTokens("abcdefghi")).toBe(3);
        expect(estimateTextTokens("abcdefgh", 3.2)).toBe(3);
    });
});

describe("formatTokens", () => {
    it("rounds to thousands above a thousand", () => {
        expect(formatTokens(999)).toBe("999");
        expect(formatTokens(1234)).toBe("1.2k");
        expect(formatTokens(12345)).toBe("12k");
    });

    it("divides multiples of 1024 by that, as context windows are quoted", () => {
        expect(formatTokens(32768)).toBe("32k");
        expect(formatTokens(131072)).toBe("128k");
        expect(formatTokens(200000)).toBe("200k");
    });
});

describe("calibrateCharsPerToken", () => {
    it("takes the first plausible measurement as is", () => {
        expect(calibrateCharsPerToken(undefined, {chars: 3500, tokens: 1000})).toEqual({
            charsPerToken: 3.5,
            samples: 1
        });
    });

    it("moves towards later measurements, quickly at first and then slowly", () => {
        const second = calibrateCharsPerToken({charsPerToken: 3.5, samples: 1}, {chars: 4500, tokens: 1000})!;
        expect(second.charsPerToken).toBeCloseTo(4);
        expect(second.samples).toBe(2);

        const settled = calibrateCharsPerToken({charsPerToken: 4, samples: 50}, {chars: 3000, tokens: 1000})!;
        expect(settled.charsPerToken).toBeCloseTo(3.8);
        expect(settled.samples).toBe(51);
    });

    it("ignores prompts too small to learn from and ratios that cannot be right", () => {
        const previous = {charsPerToken: 4, samples: 3};
        expect(calibrateCharsPerToken(previous, {chars: 1000, tokens: 100})).toBe(previous);
        expect(calibrateCharsPerToken(previous, {chars: 500, tokens: 1000})).toBe(previous);
        expect(calibrateCharsPerToken(previous, {chars: 100000, tokens: 1000})).toBe(previous);
        expect(calibrateCharsPerToken(undefined, {chars: 100, tokens: 10})).toBeUndefined();
    });
});
