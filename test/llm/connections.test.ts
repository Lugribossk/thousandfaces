import type {Selectable} from "kysely";
import {describe, expect, it} from "vitest";

import type {Connection} from "../../src/db/schema.ts";
import {resolveModel} from "../../src/llm/connections.ts";

const connection = (overrides: Partial<Selectable<Connection>>): Selectable<Connection> => ({
    id: "c1",
    name: "Test",
    type: "text",
    provider: "anthropic",
    baseUrl: null,
    model: null,
    apiKey: "key",
    voice: null,
    thinking: 1,
    vision: 0,
    managed: null,
    modelTier: null,
    serverPath: null,
    createdAt: "2026-09-11T00:00:00.000Z",
    ...overrides
});

const signal = new AbortController().signal;

describe("resolveModel", () => {
    it("takes a catalog model by id", async () => {
        const {provider, model} = await resolveModel(connection({model: "claude-sonnet-5-5"}), signal);

        expect(provider.id).toBe("anthropic");
        expect(model.id).toBe("claude-sonnet-5-5");
        expect(model.name).not.toBe("claude-sonnet-5-5");
    });

    it("shapes a model the catalog lacks like the one whose id it shares the most of", async () => {
        const {model} = await resolveModel(connection({model: "claude-sonnet-5-5-99999999"}), signal);
        const {model: template} = await resolveModel(connection({model: "claude-sonnet-5-5"}), signal);

        expect(model).toEqual({...template, id: "claude-sonnet-5-5-99999999", name: "claude-sonnet-5-5-99999999"});
    });

    it("resolves a Gemini model through the Google provider", async () => {
        const {provider, model} = await resolveModel(
            connection({provider: "google", model: "gemini-2.5-flash"}),
            signal
        );

        expect(provider.id).toBe("google");
        expect(model.api).toBe("google-generative-ai");
    });

    it("rejects a hosted connection without a model", async () => {
        await expect(resolveModel(connection({model: " "}), signal)).rejects.toThrow("No model is configured");
    });

    it("builds a provider for an OpenAI-compatible server from the URL and model name", async () => {
        const {provider, model} = await resolveModel(
            connection({
                provider: "openai-compatible",
                baseUrl: "http://localhost:11434/v1/",
                model: "gemma4:12b",
                apiKey: null,
                vision: 1
            }),
            signal
        );

        expect(provider.id).toBe("c1");
        expect(provider.getModels()).toEqual([model]);
        expect(model).toMatchObject({
            id: "gemma4:12b",
            api: "openai-completions",
            baseUrl: "http://localhost:11434/v1",
            input: ["text", "image"]
        });
    });

    it("rejects an OpenAI-compatible connection without a URL or model", async () => {
        const compatible = {provider: "openai-compatible", model: "m"};
        await expect(resolveModel(connection({...compatible, baseUrl: null}), signal)).rejects.toThrow("server URL");
        await expect(resolveModel(connection({...compatible, baseUrl: "http://x", model: ""}), signal)).rejects.toThrow(
            "No model"
        );
    });
});
