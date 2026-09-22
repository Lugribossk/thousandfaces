import type {Selectable} from "kysely";

import type {Connection} from "../../db/schema.ts";

/** Which voice a text is spoken in, as the character's settings and the connection decide it. */
export type Voice =
    /** Whatever the server does without any voice given: OmniVoice's own voice, or the voice name of the connection. */
    | {kind: "default"}
    /** A voice designed from attributes, see voiceDesign.ts. */
    | {kind: "description"; instructions: string}
    /** A voice cloned from a clip and what is said in it. */
    | {kind: "sample"; wav: Uint8Array; transcript: string};

export type SpeechRequest = {
    text: string;
    /** An ISO language code, or undefined to let the server detect it. */
    language: string | undefined;
    voice: Voice;
    /** Fixed per message so the same text comes out the same way again. */
    seed: number;
};

/** A text-to-speech connection ready to make requests. */
export type ResolvedTts = {
    modelId: string;
    /** Which voice kinds requests can carry; the others fall back to the default voice. */
    voices: Voice["kind"][];
    /** The speech as a WAV file. Rejects with the server's reason. */
    synthesize: (request: SpeechRequest, signal: AbortSignal) => Promise<Uint8Array>;
    /** What is said in a WAV clip, for servers that also transcribe. */
    transcribe?: (wav: Uint8Array, signal: AbortSignal) => Promise<string>;
};

export type ResolveTts = (connection: Selectable<Connection>, signal: AbortSignal) => Promise<ResolvedTts>;

/** A text-to-speech model a server offers. */
export type TtsModel = {id: string};

/**
 * The message in an error response, which the audio.cpp server puts in an OpenAI-style JSON body whatever the status
 * code, or the status when the body is something else.
 */
export const responseError = async (response: Response): Promise<Error> => {
    const text = await response.text().catch(() => "");
    try {
        const body = JSON.parse(text) as {error?: {message?: string}};
        if (body.error?.message) {
            return new Error(body.error.message);
        }
    } catch {
        // Not JSON, fall through to the status.
    }
    return new Error(text.trim() || `The server answered HTTP ${response.status}.`);
};
