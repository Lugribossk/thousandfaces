import {encodeWav16} from "../../src/llm/tts/wav.ts";

/** A mono 16-bit WAV of a sine tone, for seeding voice samples without real speech. */
export const createToneWav = (seconds: number, sampleRate = 8000, frequencyHz = 440): Uint8Array =>
    encodeWav16(
        Float32Array.from(
            {length: Math.round(seconds * sampleRate)},
            (_, i) => Math.sin((2 * Math.PI * frequencyHz * i) / sampleRate) * 0.5
        ),
        sampleRate
    );
