import {describe, expect, it} from "vitest";

import {formatVoiceInstructions, parseVoiceInstructions} from "../../../src/llm/tts/voiceDesign.ts";

describe("voice design", () => {
    it("parses the picked value of each group, ignoring what is not in the vocabulary", () => {
        expect(parseVoiceInstructions("Female, elderly, warm, LOW PITCH, british accent")).toEqual({
            gender: "female",
            age: "elderly",
            pitch: "low pitch",
            accent: "british accent"
        });
    });

    it("formats in the vocabulary's group order whatever order it was picked in", () => {
        expect(formatVoiceInstructions({accent: "indian accent", gender: "male", style: "whisper"})).toBe(
            "male, whisper, indian accent"
        );
    });

    it("round-trips", () => {
        const instructions = "male, child, high pitch";

        expect(formatVoiceInstructions(parseVoiceInstructions(instructions))).toBe(instructions);
    });
});
