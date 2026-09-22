import {describe, expect, it} from "vitest";

import {encodeWav16} from "../../../src/llm/tts/wav.ts";

describe("encodeWav16", () => {
    it("writes a PCM header and clips the samples to 16 bits", () => {
        const wav = encodeWav16(Float32Array.from([0, 0.5, 1, -1, 2]), 5);

        expect(wav.length).toBe(44 + 10);
        const view = new DataView(wav.buffer);
        expect(String.fromCharCode(...wav.subarray(0, 4))).toBe("RIFF");
        expect(String.fromCharCode(...wav.subarray(8, 12))).toBe("WAVE");
        // Mono, 5 Hz, 16 bits, 10 bytes of data.
        expect(view.getUint16(22, true)).toBe(1);
        expect(view.getUint32(24, true)).toBe(5);
        expect(view.getUint16(34, true)).toBe(16);
        expect(view.getUint32(40, true)).toBe(10);
        expect(view.getInt16(44, true)).toBe(0);
        expect(view.getInt16(48, true)).toBe(0x7fff);
        expect(view.getInt16(50, true)).toBe(-0x8000);
        expect(view.getInt16(52, true)).toBe(0x7fff);
    });
});
