import {describe, expect, it} from "vitest";

import {parseSamplingParams} from "../../src/prompt/samplingParams.ts";

describe("parseSamplingParams", () => {
    it("gives undefined for nothing stored", () => {
        expect(parseSamplingParams(null)).toBeUndefined();
        expect(parseSamplingParams("  ")).toBeUndefined();
    });

    it("parses a JSON object", () => {
        expect(parseSamplingParams('{"top_k": 64, "min_p": 0.05}')).toEqual({top_k: 64, min_p: 0.05});
    });

    it("rejects anything but an object", () => {
        expect(() => parseSamplingParams("not json")).toThrow("not valid JSON");
        expect(() => parseSamplingParams("[1, 2]")).toThrow("must be a JSON object");
        expect(() => parseSamplingParams("null")).toThrow("must be a JSON object");
    });
});
