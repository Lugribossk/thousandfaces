import type {Selectable} from "kysely";

import type {Connection} from "../../db/schema.ts";
import {readApiKey} from "../apiKeys.ts";
import {trimUrl} from "../localServer.ts";

import {type ResolvedTts, responseError, type SpeechRequest} from "./ResolvedTts.ts";

/** OpenAI's own default, which the compatible servers tend to offer under the same name. */
const defaultVoice = "alloy";

/** The body of a request to the OpenAI speech API, which the compatible servers take too. */
export const speechBody = (modelId: string, voiceName: string, request: SpeechRequest): Record<string, unknown> => {
    const body: Record<string, unknown> = {
        model: modelId,
        input: request.text,
        voice: voiceName,
        response_format: "wav"
    };
    // Only OpenAI's newer speech models take instructions; a server that does not ignores the field.
    if (request.voice.kind === "description") {
        body.instructions = request.voice.instructions;
    }
    return body;
};

/**
 * A service with an OpenAI-style speech API, from the URL, model and voice name the user entered. Nothing is asked of the
 * server first, like the compatible chat provider. The voice is the connection's; a character's designed voice is sent as
 * instructions, and a sample cannot be sent at all.
 */
export const resolveOpenaiSpeech = (connection: Selectable<Connection>): ResolvedTts => {
    if (connection.baseUrl === null || connection.baseUrl.trim() === "") {
        throw new Error("No server URL is configured for the connection.");
    }
    const modelId = connection.model?.trim();
    if (!modelId) {
        throw new Error("No model is configured for the connection.");
    }
    const baseUrl = trimUrl(connection.baseUrl);
    const typedVoice = connection.voice?.trim() ?? "";
    const voiceName = typedVoice === "" ? defaultVoice : typedVoice;

    const synthesize = async (request: SpeechRequest, signal: AbortSignal): Promise<Uint8Array> => {
        const apiKey = await readApiKey(connection.apiKey);
        const response = await fetch(`${baseUrl}/audio/speech`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...(apiKey ? {Authorization: `Bearer ${apiKey}`} : {})
            },
            body: JSON.stringify(speechBody(modelId, voiceName, request)),
            signal
        });
        if (!response.ok) {
            throw await responseError(response);
        }
        return new Uint8Array(await response.arrayBuffer());
    };

    return {modelId, voices: ["default", "description"], synthesize};
};
