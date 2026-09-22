import {describe, expect, it} from "vitest";

import {messageSeed, speechLanguage} from "../../../src/llm/tts/speechRequest.ts";

describe("speechLanguage", () => {
    it("is English when the conversation sets nothing", () => {
        expect(speechLanguage("")).toBe("en");
        expect(speechLanguage("  ")).toBe("en");
    });

    it("takes the primary subtag of a code", () => {
        expect(speechLanguage("fr")).toBe("fr");
        expect(speechLanguage("pt-BR")).toBe("pt");
        expect(speechLanguage("ZH_Hans")).toBe("zh");
    });

    it("leaves a language written out to the server", () => {
        expect(speechLanguage("Deutsch")).toBeUndefined();
        expect(speechLanguage("Brazilian Portuguese")).toBeUndefined();
    });
});

describe("messageSeed", () => {
    it("is the same for the same id and positive", () => {
        const id = "00000000-0000-4000-8000-000000000101";

        expect(messageSeed(id)).toBe(messageSeed(id));
        expect(messageSeed(id)).toBeGreaterThan(0);
    });

    it("differs between ids", () => {
        expect(messageSeed("a")).not.toBe(messageSeed("b"));
    });
});
