import {afterEach, describe, expect, it, vi} from "vitest";

import {GenerationProfile} from "../../src/llm/GenerationProfile.ts";

describe("GenerationProfile", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        performance.clearMeasures();
    });

    const phaseSpans = (calls: [string, PerformanceMeasureOptions?][]) =>
        calls.map(([name, options]) => {
            const {start, end, detail} = options!;
            return {name, start, end, track: detail.devtools.track};
        });

    it("lays the phases end to end on the LLM track", () => {
        const now = vi.spyOn(performance, "now");
        now.mockReturnValue(100);
        const profile = new GenerationProfile();
        const measure = vi.spyOn(performance, "measure");

        now.mockReturnValue(150);
        profile.phase("resolve model");
        now.mockReturnValue(180);
        profile.phase("build prompt");
        now.mockReturnValue(400);
        profile.phase("wait for first token");

        expect(phaseSpans(measure.mock.calls as [string, PerformanceMeasureOptions?][])).toEqual([
            {name: "resolve model", start: 100, end: 150, track: "LLM"},
            {name: "build prompt", start: 150, end: 180, track: "LLM"},
            {name: "wait for first token", start: 180, end: 400, track: "LLM"}
        ]);
    });

    it("takes a color and properties per phase, defaulting the color", () => {
        const measure = vi.spyOn(performance, "measure");
        const profile = new GenerationProfile();

        profile.phase("stream", {properties: [["Model", "gemma-4-12b"]]});
        profile.phase("failed", {color: "error"});

        const devtools = measure.mock.calls.map(
            ([, options]) => (options as PerformanceMeasureOptions).detail.devtools
        );
        expect(devtools[0].color).toBe("secondary");
        expect(devtools[0].properties).toEqual([["Model", "gemma-4-12b"]]);
        expect(devtools[1].color).toBe("error");
    });
});
