import {describe, expect, it} from "vitest";

import type {AssembledContext} from "../../src/prompt/assembleContext.ts";
import {estimatePromptSize, fitInContext, replyReserveTokens} from "../../src/prompt/contextBudget.ts";

describe("estimatePromptSize", () => {
    it("adds up the parts, the messages, the images and the tools at the given ratio", () => {
        const assembled: AssembledContext = {
            systemParts: [
                {label: "Conversation prompt", text: "a".repeat(400)},
                {label: "Story so far", text: "b".repeat(200)}
            ],
            messages: [
                {role: "user", text: "c".repeat(100), imageId: "img", model: null, timestamp: 0},
                {role: "assistant", text: "d".repeat(100), imageId: undefined, model: "m", timestamp: 0}
            ],
            tools: [],
            thinkingPrefill: undefined
        };

        const size = estimatePromptSize(assembled, 4, () => 256);

        expect(size.parts).toEqual([
            {label: "Conversation prompt", tokens: 100},
            {label: "Story so far", tokens: 50}
        ]);
        expect(size.messageTokens).toBe(50);
        expect(size.imageTokens).toBe(256);
        expect(size.toolTokens).toBe(0);
        expect(size.prefillTokens).toBe(0);
        expect(size.total).toBe(456);
        expect(estimatePromptSize(assembled, 2, () => 0).total).toBe(400);

        const prefilled = estimatePromptSize({...assembled, thinkingPrefill: "e".repeat(40)}, 4, () => 256);
        expect(prefilled.prefillTokens).toBe(10);
        expect(prefilled.total).toBe(466);
    });
});

describe("fitInContext", () => {
    it("keeps the reserve free and warns before it is reached", () => {
        const limit = 8000 - replyReserveTokens;
        expect(fitInContext(1000, 8000)).toEqual({state: "fits", limit});
        expect(fitInContext(limit * 0.95, 8000).state).toBe("nearly");
        expect(fitInContext(limit + 1, 8000).state).toBe("over");
        expect(fitInContext(0, 1000).state).toBe("fits");
        expect(fitInContext(1, 1000).state).toBe("over");
    });
});
