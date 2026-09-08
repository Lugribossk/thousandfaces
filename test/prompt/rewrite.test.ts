import {describe, expect, it} from "vitest";

import {rewriteInstruction} from "../../src/prompt/rewrite.ts";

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
