import {describe, expect, it} from "vitest";

import {estimateImageTokens} from "../../src/llm/imageTokens.ts";

describe("estimateImageTokens", () => {
    it("is flat for Gemma whatever the size", () => {
        expect(estimateImageTokens("gemma-4-31b", 100, 100)).toBe(256);
        expect(estimateImageTokens("gemma-4-31b", 1536, 1024)).toBe(256);
    });

    it("grows with the area for Claude, after their downscale", () => {
        expect(estimateImageTokens("claude-sonnet-4-5", 750, 1000)).toBe(1000);
        expect(estimateImageTokens("claude-sonnet-4-5", 3136, 3136)).toBe(
            estimateImageTokens("claude-sonnet-4-5", 1568, 1568)
        );
    });

    it("follows DeepSeek's table by long side, flat below it and capped above", () => {
        expect(estimateImageTokens("deepseek-v4.1", 256, 256)).toBe(186);
        expect(estimateImageTokens("deepseek-v4.1", 512, 300)).toBe(186);
        expect(estimateImageTokens("deepseek-v4.1", 768, 768)).toBe(384);
        expect(estimateImageTokens("deepseek-v4.1", 600, 1024)).toBe(654);
        expect(estimateImageTokens("deepseek-v4.1", 896, 400)).toBe(519);
        expect(estimateImageTokens("deepseek-v4.1", 4000, 4000)).toBe(996);
    });

    it("counts tiles for OpenAI and patches for Qwen, with a fallback for the rest", () => {
        expect(estimateImageTokens("gpt-5", 512, 512)).toBe(255);
        expect(estimateImageTokens("qwen3-vl", 280, 280)).toBe(25);
        expect(estimateImageTokens("mystery-model", 4000, 4000)).toBe(500);
    });
});
