import {describe, expect, it} from "vitest";

import {resolveFauxSpeech} from "../../../src/llm/tts/fauxSpeech.ts";

const signal = new AbortController().signal;

/** The data chunk's byte count from the header, at 16 bits and 24 kHz. */
const seconds = (wav: Uint8Array): number => new DataView(wav.buffer).getUint32(40, true) / 2 / 24000;

describe("resolveFauxSpeech", () => {
    it("gives a WAV about as long as the sentence would take to say", async () => {
        const {synthesize} = resolveFauxSpeech();

        const text = "A sentence of about sixty characters, which takes a while to say.";
        const short = await synthesize({text: "Hi.", language: "en", voice: {kind: "default"}, seed: 1}, signal);
        const long = await synthesize({text, language: "en", voice: {kind: "default"}, seed: 1}, signal);

        expect(String.fromCharCode(...short.subarray(0, 4))).toBe("RIFF");
        expect(seconds(short)).toBeCloseTo(0.3);
        expect(seconds(long)).toBeCloseTo(text.length * 0.03);
    });

    it("stops waiting when aborted", async () => {
        const {synthesize} = resolveFauxSpeech();
        const controller = new AbortController();

        const result = synthesize({text: "Hi.", language: "en", voice: {kind: "default"}, seed: 1}, controller.signal);
        controller.abort(new Error("Stopped."));

        await expect(result).rejects.toThrow("Stopped.");
    });

    it("transcribes to a fixed sentence", async () => {
        const {transcribe} = resolveFauxSpeech();

        expect(await transcribe!(new Uint8Array(), signal)).toBe("A few words said in the clip.");
    });
});
