import type {Selectable} from "kysely";
import {afterEach, describe, expect, it, vi} from "vitest";

import type {Connection} from "../../../src/db/schema.ts";
import {resolveOpenaiSpeech} from "../../../src/llm/tts/openaiSpeech.ts";

const connection = (overrides: Partial<Selectable<Connection>> = {}): Selectable<Connection> => ({
    id: "c1",
    name: "OpenAI",
    type: "tts",
    provider: "openai-compatible-tts",
    baseUrl: "https://api.openai.com/v1/",
    model: "gpt-4o-mini-tts",
    apiKey: "raw:sk-test",
    voice: "coral",
    thinking: 1,
    vision: 0,
    managed: null,
    modelTier: null,
    serverPath: null,
    createdAt: "2026-09-20T00:00:00.000Z",
    ...overrides
});

const signal = new AbortController().signal;

describe("resolveOpenaiSpeech", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("posts to the speech endpoint with the key, model, voice and WAV format", async () => {
        const calls: {url: string; init: RequestInit}[] = [];
        vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
            calls.push({url, init});
            return new Response(new Uint8Array([1]), {headers: {"Content-Type": "audio/wav"}});
        });

        const resolved = resolveOpenaiSpeech(connection());
        await resolved.synthesize(
            {text: "Hi.", language: "en", voice: {kind: "description", instructions: "whisper"}, seed: 1},
            signal
        );

        expect(calls[0]!.url).toBe("https://api.openai.com/v1/audio/speech");
        expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer sk-test");
        expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
            model: "gpt-4o-mini-tts",
            input: "Hi.",
            voice: "coral",
            response_format: "wav",
            instructions: "whisper"
        });
    });

    it("falls back to alloy without a voice name and sends no key when there is none", async () => {
        const calls: RequestInit[] = [];
        vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
            calls.push(init);
            return new Response(new Uint8Array([1]));
        });

        const resolved = resolveOpenaiSpeech(connection({voice: null, apiKey: null}));
        await resolved.synthesize({text: "Hi.", language: "en", voice: {kind: "default"}, seed: 1}, signal);

        expect(JSON.parse(calls[0]!.body as string).voice).toBe("alloy");
        expect(calls[0]!.headers).not.toHaveProperty("Authorization");
    });

    it("rejects with the error body", async () => {
        vi.stubGlobal("fetch", async () =>
            Response.json({error: {message: "Incorrect API key provided"}}, {status: 401})
        );

        const resolved = resolveOpenaiSpeech(connection());

        await expect(
            resolved.synthesize({text: "Hi.", language: "en", voice: {kind: "default"}, seed: 1}, signal)
        ).rejects.toThrow("Incorrect API key provided");
    });

    it("throws without a URL or model", () => {
        expect(() => resolveOpenaiSpeech(connection({baseUrl: null}))).toThrow("server URL");
        expect(() => resolveOpenaiSpeech(connection({model: " "}))).toThrow("No model");
    });
});
