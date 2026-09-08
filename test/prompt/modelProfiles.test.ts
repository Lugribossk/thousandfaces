import {describe, expect, it} from "vitest";

import {matchModelProfile} from "../../src/prompt/modelProfiles.ts";

describe("matchModelProfile", () => {
    const profiles = [
        {name: "Gemma 4", pattern: "gemma-4*"},
        {name: "Gemma 4 large", pattern: "gemma-4-31b*"},
        {name: "Qwen 3", pattern: "*qwen3*"},
        {name: "DeepSeek", pattern: "deepseek*"}
    ];

    it("matches globs case-insensitively against the whole id", () => {
        expect(matchModelProfile(profiles, "Gemma-4-12b")?.name).toBe("Gemma 4");
        expect(matchModelProfile(profiles, "unsloth/Qwen3-8B-Q4_K_M.gguf")?.name).toBe("Qwen 3");
        expect(matchModelProfile(profiles, "deepseek-chat")?.name).toBe("DeepSeek");
        expect(matchModelProfile(profiles, "my-deepseek")).toBeUndefined();
    });

    it("matches any of several names", () => {
        expect(matchModelProfile(profiles, ["unsloth/gemma-4-12b-it-GGUF:Q5_K_XL", "gemma-4-12b"])?.name).toBe(
            "Gemma 4"
        );
        expect(matchModelProfile(profiles, ["a", "b"])).toBeUndefined();
    });

    it("prefers the longest matching pattern", () => {
        expect(matchModelProfile(profiles, "gemma-4-31b-it")?.name).toBe("Gemma 4 large");
    });

    it("treats regex characters in the pattern literally", () => {
        expect(matchModelProfile([{pattern: "a.b"}], "axb")).toBeUndefined();
        expect(matchModelProfile([{pattern: "a.b"}], "a.b")).toBeDefined();
    });
});
