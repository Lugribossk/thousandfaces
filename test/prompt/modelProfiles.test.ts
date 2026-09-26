import {describe, expect, it} from "vitest";

import {matchModelProfile} from "../../src/prompt/modelProfiles.ts";

describe("matchModelProfile", () => {
    const profile = (name: string, pattern: string, createdAt = "2026-01-01 00:00:00.000") => ({
        id: name,
        name,
        pattern,
        createdAt
    });
    const profiles = [
        profile("Gemma 4", "gemma-4*"),
        profile("Gemma 4 large", "gemma-4-31b*"),
        profile("Qwen 3", "*qwen3*"),
        profile("DeepSeek", "deepseek*")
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

    it("prefers the oldest profile between equally long patterns, whatever order they come in", () => {
        const older = profile("Older", "*gemma*", "2026-01-01 00:00:00.000");
        const newer = profile("Newer", "gemma-*", "2026-01-02 00:00:00.000");

        expect(matchModelProfile([newer, older], "gemma-4")?.name).toBe("Older");
        expect(matchModelProfile([older, newer], "gemma-4")?.name).toBe("Older");
    });

    it("treats regex characters in the pattern literally", () => {
        expect(matchModelProfile([profile("Dot", "a.b")], "axb")).toBeUndefined();
        expect(matchModelProfile([profile("Dot", "a.b")], "a.b")).toBeDefined();
    });
});
