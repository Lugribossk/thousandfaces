import type {Selectable} from "kysely";
import {afterEach, describe, expect, it, vi} from "vitest";

import type {Connection} from "../../../src/db/schema.ts";
import {audiocppServer, resolveAudiocpp, speechBody} from "../../../src/llm/tts/audiocpp.ts";

const connection = (overrides: Partial<Selectable<Connection>> = {}): Selectable<Connection> => ({
    id: "c1",
    name: "audio.cpp",
    type: "tts",
    provider: "audiocpp",
    baseUrl: "http://localhost:9940",
    model: null,
    apiKey: null,
    voice: null,
    thinking: 1,
    vision: 0,
    managed: null,
    modelTier: null,
    serverPath: null,
    createdAt: "2026-09-20T00:00:00.000Z",
    ...overrides
});

const models = [
    {id: "omnivoice", task: "tts", mode: "offline", loaded: false},
    {id: "omnivoice-stream", task: "tts", mode: "streaming", loaded: false},
    {id: "parakeet", task: "asr", mode: "offline", loaded: false}
];

const wav = new Uint8Array([82, 73, 70, 70]);

/** Answers the probe endpoints and records the speech and transcription requests. */
const stubServer = (entries: unknown = models) => {
    const requests: {path: string; body: unknown}[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
        const path = new URL(url).pathname;
        if (path === "/health") {
            return Response.json({status: "ok", backend: "cuda", models: 2});
        }
        if (path === "/v1/models") {
            return Response.json({object: "list", data: entries});
        }
        if (path === "/v1/audio/speech") {
            requests.push({path, body: JSON.parse(init!.body as string)});
            return new Response(wav, {headers: {"Content-Type": "audio/wav"}});
        }
        if (path === "/v1/audio/transcriptions") {
            requests.push({path, body: init!.body});
            return Response.json({text: " The lantern swung. "});
        }
        return new Response("Not found", {status: 404});
    });
    return requests;
};

const signal = new AbortController().signal;

describe("audiocppServer.probe", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("lists the speech models without the streaming and transcription entries", async () => {
        stubServer();

        const offered = await audiocppServer.probe("http://localhost:9940");

        expect(offered.map(model => model.id)).toEqual(["omnivoice"]);
    });

    it("rejects when something else answers", async () => {
        vi.stubGlobal("fetch", () => Promise.resolve(Response.json({hello: "world"})));

        await expect(audiocppServer.probe("http://localhost:9940")).rejects.toThrow("other than audio.cpp");
    });

    it("rejects when the server is not there", async () => {
        vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));

        await expect(audiocppServer.probe("http://localhost:9940")).rejects.toThrow("No audio.cpp server answered");
    });
});

describe("resolveAudiocpp", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("takes the only speech model when the connection names none, and offers transcription", async () => {
        stubServer();

        const resolved = await resolveAudiocpp(connection(), signal);

        expect(resolved.modelId).toBe("omnivoice");
        expect(resolved.transcribe).toBeDefined();
    });

    it("requests the model the connection names even when the server does not list it", async () => {
        const requests = stubServer();

        const resolved = await resolveAudiocpp(connection({model: "other"}), signal);
        await resolved.synthesize({text: "Hi.", language: "en", voice: {kind: "default"}, seed: 3}, signal);

        expect(resolved.modelId).toBe("other");
        expect(requests[0]!.body).toEqual({model: "other", input: "Hi.", language: "en", seed: 3});
    });

    it("rejects with the server's reason whatever the status code", async () => {
        stubServer();
        const resolved = await resolveAudiocpp(connection(), signal);
        vi.stubGlobal("fetch", () =>
            Promise.resolve(Response.json({error: {message: "unsupported OmniVoice language 'xx'"}}, {status: 500}))
        );

        await expect(
            resolved.synthesize({text: "Hi.", language: "xx", voice: {kind: "default"}, seed: 1}, signal)
        ).rejects.toThrow("unsupported OmniVoice language 'xx'");
    });

    it("transcribes a clip as a multipart upload and trims the answer", async () => {
        const requests = stubServer();
        const resolved = await resolveAudiocpp(connection(), signal);

        const text = await resolved.transcribe!(wav, signal);

        expect(text).toBe("The lantern swung.");
        const form = requests[0]!.body as FormData;
        expect(form.get("model")).toBe("parakeet");
        expect(form.get("file")).toBeInstanceOf(Blob);
    });

    it("has no transcription without a transcription model", async () => {
        stubServer(models.filter(model => model.task === "tts"));

        const resolved = await resolveAudiocpp(connection(), signal);

        expect(resolved.transcribe).toBeUndefined();
    });

    it("rejects without a speech model or with several unnamed ones", async () => {
        stubServer([{id: "parakeet", task: "asr"}]);
        await expect(resolveAudiocpp(connection(), signal)).rejects.toThrow("no text-to-speech model");

        stubServer([
            {id: "a", task: "tts"},
            {id: "b", task: "tts"}
        ]);
        await expect(resolveAudiocpp(connection(), signal)).rejects.toThrow("several");
    });
});

describe("speechBody", () => {
    it("sends a designed voice as instructions", () => {
        expect(
            speechBody("omnivoice", {
                text: "Hi.",
                language: undefined,
                voice: {kind: "description", instructions: "female, low pitch"},
                seed: 7
            })
        ).toEqual({model: "omnivoice", input: "Hi.", seed: 7, instructions: "female, low pitch"});
    });

    it("sends a sample inline as base64 with its transcript", () => {
        const body = speechBody("omnivoice", {
            text: "Hi.",
            language: "en",
            voice: {kind: "sample", wav: new Uint8Array([1, 2, 3]), transcript: "Hello there."},
            seed: 7
        });

        expect(body.voice_ref).toEqual({type: "base64", data: "AQID"});
        expect(body.reference_text).toBe("Hello there.");
    });
});
