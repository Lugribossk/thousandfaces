import type {ResolvedTts, SpeechRequest, Voice} from "./ResolvedTts.ts";
import {encodeWav16} from "./wav.ts";

/** The seconds a sentence takes to play per character, and the least any takes, so a reading has some length to it. */
const secondsPerCharacter = 0.03;
const minSeconds = 0.3;
const maxSeconds = 4;
/** About what a warm local server takes for a sentence. */
const delayMs = 150;
const sampleRate = 24000;

/** A tone per voice, so switching the character's voice can be heard. */
const frequencyHz = (voice: Voice): number => {
    switch (voice.kind) {
        case "description": {
            let hash = 0;
            for (const char of voice.instructions) {
                hash = (hash * 31 + char.charCodeAt(0)) % 1000;
            }
            return 260 + hash / 5;
        }
        case "sample":
            return 330;
        default:
            return 220;
    }
};

/** A tone as long as the sentence would take to say, fading in and out so the sentences are told apart. */
const toneWav = ({text, voice}: SpeechRequest): Uint8Array => {
    const seconds = Math.min(maxSeconds, Math.max(minSeconds, text.length * secondsPerCharacter));
    const frequency = frequencyHz(voice);
    const length = Math.round(seconds * sampleRate);
    const fade = Math.round(sampleRate * 0.02);
    const samples = Float32Array.from({length}, (_, i) => {
        const envelope = Math.min(1, i / fade, (length - i) / fade);
        return Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 0.3 * envelope;
    });
    return encodeWav16(samples, sampleRate);
};

const wait = (ms: number, signal: AbortSignal): Promise<void> =>
    new Promise((resolve, reject) => {
        const abort = () => {
            clearTimeout(timer);
            reject(signal.reason instanceof Error ? signal.reason : new Error("Stopped."));
        };
        if (signal.aborted) {
            abort();
            return;
        }
        const timer = setTimeout(() => {
            signal.removeEventListener("abort", abort);
            resolve();
        }, ms);
        signal.addEventListener("abort", abort, {once: true});
    });

/**
 * A voice connection that needs no server: every sentence becomes a tone of about the length it would take to say. The
 * reading pipeline and the player run for real, so the speech features can be tried and tested without a voice model.
 */
export const resolveFauxSpeech = (): ResolvedTts => ({
    modelId: "faux-voice",
    voices: ["default", "description", "sample"],
    synthesize: async (request, signal) => {
        await wait(delayMs, signal);
        return toneWav(request);
    },
    transcribe: async (_wav, signal) => {
        await wait(delayMs, signal);
        return "A few words said in the clip.";
    }
});
