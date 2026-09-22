import type {Selectable} from "kysely";

import {toBase64} from "../../data/bytes.ts";
import type {Connection} from "../../db/schema.ts";
import {type LocalModel, type LocalServer, serverAsker, trimUrl} from "../localServer.ts";

import {type ResolvedTts, responseError, type SpeechRequest} from "./ResolvedTts.ts";

/** What the server lists under /v1/models: every model in its config, with what it does and how. */
type AudiocppModelEntry = {
    id: string;
    task?: string;
    /** "streaming" entries only answer streaming requests, which this app does not make. */
    mode?: string;
    loaded?: boolean;
};

/** Both the OpenAI list shape and a bare array, since the server's docs do not say which. */
const entriesOf = (body: {data?: AudiocppModelEntry[]} | AudiocppModelEntry[]): AudiocppModelEntry[] =>
    Array.isArray(body) ? body : (body.data ?? []);

const listModels = async (baseUrl: string, signal?: AbortSignal): Promise<AudiocppModelEntry[]> => {
    const ask = serverAsker(baseUrl, "audio.cpp", signal);
    const health = await ask<{status?: string}>("/health");
    if (health.status !== "ok") {
        throw new Error(`Something other than audio.cpp answered at ${trimUrl(baseUrl)}.`);
    }
    return entriesOf(await ask("/v1/models"));
};

const isSpeechModel = (entry: AudiocppModelEntry): boolean => entry.task === "tts" && entry.mode !== "streaming";

/** Asks an audio.cpp server which text-to-speech models it serves, leaving out the transcription and streaming entries. */
const probe = async (baseUrl: string, signal?: AbortSignal): Promise<LocalModel[]> => {
    const models = (await listModels(baseUrl, signal)).filter(isSpeechModel);
    if (models.length === 0) {
        throw new Error("The server has no text-to-speech model.");
    }
    return models.map(entry => ({
        id: entry.id,
        alias: undefined,
        contextWindow: undefined,
        vision: undefined,
        thinking: undefined
    }));
};

export const audiocppServer: LocalServer = {
    label: "audio.cpp",
    defaultUrls: ["http://localhost:9940", "http://localhost:8080"],
    hint:
        "Start audiocpp_server with a config that has a tts model, e.g. OmniVoice, and it shows up here. A transcription " +
        "model like Parakeet lets the app write down what a voice sample says.",
    probe
};

/** The body of a speech request as the server takes it, see .claude/docs/audiocpp-notes.md for what it ignores. */
export const speechBody = (modelId: string, request: SpeechRequest): Record<string, unknown> => {
    const body: Record<string, unknown> = {model: modelId, input: request.text, seed: request.seed};
    if (request.language) {
        body.language = request.language;
    }
    switch (request.voice.kind) {
        case "description":
            body.instructions = request.voice.instructions;
            break;
        case "sample":
            body.voice_ref = {type: "base64", data: toBase64(request.voice.wav)};
            body.reference_text = request.voice.transcript;
            break;
        default:
            break;
    }
    return body;
};

/**
 * Checks the server has the connection's model, or its only speech model when none is named, and returns the requests
 * against it. Transcription is offered when the server also has a model for that.
 */
export const resolveAudiocpp = async (
    connection: Selectable<Connection>,
    signal: AbortSignal
): Promise<ResolvedTts> => {
    if (connection.baseUrl === null || connection.baseUrl.trim() === "") {
        throw new Error("No server URL is configured for the connection.");
    }
    const baseUrl = trimUrl(connection.baseUrl);
    const entries = await listModels(baseUrl, signal);
    const speech = entries.filter(isSpeechModel);
    const configured = connection.model?.trim();
    let modelId: string;
    if (configured) {
        // Requested by that name even when unlisted, e.g. when the server was restarted with another config.
        modelId = configured;
    } else if (speech.length === 1) {
        modelId = speech[0]!.id;
    } else if (speech.length === 0) {
        throw new Error("The server has no text-to-speech model.");
    } else {
        throw new Error(
            "The server offers several text-to-speech models. Pick one for the connection in the settings."
        );
    }
    const transcriber = entries.find(entry => entry.task === "asr" && entry.mode !== "streaming");

    const synthesize = async (request: SpeechRequest, requestSignal: AbortSignal): Promise<Uint8Array> => {
        const response = await fetch(`${baseUrl}/v1/audio/speech`, {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify(speechBody(modelId, request)),
            signal: requestSignal
        });
        if (!response.ok) {
            throw await responseError(response);
        }
        return new Uint8Array(await response.arrayBuffer());
    };

    const transcribe = async (wav: Uint8Array, requestSignal: AbortSignal): Promise<string> => {
        const form = new FormData();
        form.append("file", new Blob([wav as BlobPart], {type: "audio/wav"}), "sample.wav");
        form.append("model", transcriber!.id);
        const response = await fetch(`${baseUrl}/v1/audio/transcriptions`, {
            method: "POST",
            body: form,
            signal: requestSignal
        });
        if (!response.ok) {
            throw await responseError(response);
        }
        const body = (await response.json()) as {text?: string};
        return body.text?.trim() ?? "";
    };

    return {
        modelId,
        voices: ["default", "description", "sample"],
        synthesize,
        transcribe: transcriber ? transcribe : undefined
    };
};
