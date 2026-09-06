import {
    type Api,
    type Context,
    createProvider,
    fauxAssistantMessage,
    fauxProvider,
    type FauxProviderHandle,
    fauxText,
    fauxThinking,
    type Model,
    type Provider
} from "@earendil-works/pi-ai";
import {openAICompletionsApi} from "@earendil-works/pi-ai/api/openai-completions.lazy";
import {anthropicProvider} from "@earendil-works/pi-ai/providers/anthropic";
import {openaiProvider} from "@earendil-works/pi-ai/providers/openai";
import type {Selectable} from "kysely";

import type {Connection} from "../db/schema.ts";

export type ConnectionProvider = Connection["provider"];

export type ConnectionField = "baseUrl" | "model" | "apiKey" | "thinking" | "vision";

/** Display name and the connection fields each provider actually uses, for the settings UI. */
export const providerInfo: Record<ConnectionProvider, {label: string; fields: ConnectionField[]}> = {
    llamacpp: {label: "llama.cpp", fields: ["baseUrl", "model", "thinking", "vision"]},
    openai: {label: "OpenAI", fields: ["model", "apiKey", "thinking"]},
    anthropic: {label: "Anthropic", fields: ["model", "apiKey", "thinking"]},
    faux: {label: "Dummy", fields: []}
};

export type ResolvedModel = {
    provider: Provider;
    model: Model<Api>;
    /** Runs right before streaming with the context about to be sent, so the dummy can script its reply to it. */
    prepare?: (context: Context) => void;
};

export type ResolveModel = (connection: Selectable<Connection>, signal: AbortSignal) => Promise<ResolvedModel>;

/** Turns a connection into a pi-ai provider and the model to request from it. */
export const resolveModel: ResolveModel = async (connection, signal) => {
    switch (connection.provider) {
        case "llamacpp":
            return resolveLlamacpp(connection, signal);
        case "openai":
            return resolveHosted(openaiProvider(), connection);
        case "anthropic":
            return resolveHosted(anthropicProvider(), connection);
        case "faux":
            return resolveFaux(connection);
    }
};

const resolveHosted = (provider: Provider, connection: Selectable<Connection>): ResolvedModel => {
    if (connection.model === null || connection.model === "") {
        throw new Error("No model is configured for the connection.");
    }
    const model = provider.getModels().find(candidate => candidate.id === connection.model);
    if (!model) {
        throw new Error(`Unknown ${provider.name} model "${connection.model}".`);
    }
    return {provider, model};
};

const resolveLlamacpp = async (connection: Selectable<Connection>, signal: AbortSignal): Promise<ResolvedModel> => {
    if (connection.baseUrl === null || connection.baseUrl === "") {
        throw new Error("No server URL is configured for the connection.");
    }
    // The OpenAI-compatible endpoints live under /v1, which users should not have to know about.
    const baseUrl = `${connection.baseUrl.replace(/\/+$/, "")}/v1`;

    // llama.cpp serves whatever model it was started with, so ask it instead of making the user configure it. The
    // context size is set on startup too, so it comes from the same place even when the model id is configured.
    const response = await fetch(`${baseUrl}/models`, {signal});
    if (!response.ok) {
        throw new Error(`Listing models failed with HTTP ${response.status}.`);
    }
    const body = (await response.json()) as {data?: {id: string; meta?: {n_ctx?: number}}[]};
    const loaded = body.data?.[0];
    if (!loaded) {
        throw new Error("The server has no model loaded.");
    }
    const modelId = connection.model === null || connection.model === "" ? loaded.id : connection.model;
    const contextWindow = loaded.meta?.n_ctx ?? 32768;

    const model: Model<"openai-completions"> = {
        id: modelId,
        name: modelId,
        api: "openai-completions",
        provider: connection.id,
        baseUrl,
        reasoning: true,
        // The server does not say whether the loaded model has a vision projector, so the user tells us.
        input: connection.vision === 1 ? ["text", "image"] : ["text"],
        cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0},
        contextWindow,
        maxTokens: 8192,
        compat: {
            supportsDeveloperRole: false,
            supportsReasoningEffort: false,
            // llama.cpp toggles thinking per request through the chat template, and then returns it separately as
            // reasoning_content whatever its --reasoning-format default is.
            thinkingFormat: "chat-template",
            chatTemplateKwargs: {enable_thinking: {$var: "thinking.enabled"}}
        }
    };
    const provider = createProvider({
        id: connection.id,
        name: connection.name,
        baseUrl,
        // pi-ai's OpenAI client refuses to run without some key, so keyless local servers get a placeholder they ignore.
        auth: {apiKey: {name: connection.name, resolve: async () => ({auth: {apiKey: connection.apiKey ?? "none"}})}},
        models: [model],
        api: openAICompletionsApi()
    });
    return {provider, model};
};

/** Something shaped like what the utility asked for, told apart by the output shape its system prompt describes. */
const dummyUtilityAnswer = (context: Context): string => {
    const system = context.systemPrompt ?? "";
    const prompt = context.messages.at(-1)?.content;
    const dummyScenario = (n: number) => ({
        title: `Dummy scene ${n}`,
        scenario: `Dummy scenario number ${n}, at dusk in a dummy setting. Nothing much happens in it, and the question is whether anything will.`,
        opening: `*{{char}} looks up from the dummy scene.* "Ah, {{user}}. Scene ${n}, is it?"`
    });
    if (system.includes('"scenarios"')) {
        const count = Number(/Propose (\d+)/.exec(typeof prompt === "string" ? prompt : "")?.[1] ?? 3);
        return JSON.stringify({scenarios: Array.from({length: count}, (_, i) => dummyScenario(i + 1))});
    }
    if (system.includes("changed scenario")) {
        return JSON.stringify({...dummyScenario(0), title: "Changed dummy scene"});
    }
    const dummyCharacter = (n: number) => ({
        name: `Dummy ${n}`,
        prompt: `You are {{char}}, dummy character number ${n}. You say little and mean less, and you call the user {{user}}.`,
        scenario: `{{user}} finds {{char}} standing exactly where dummy number ${n} would stand.`,
        examples: `<START>\n{{user}}: Who are you?\n{{char}}: "Dummy ${n}. Who else?"`,
        greetings: [`*{{char}} nods.* "So. You found number ${n}."`, `"{{user}}. Sit, if you like."`]
    });
    if (system.includes('"characters"')) {
        const count = Number(/Propose (\d+)/.exec(typeof prompt === "string" ? prompt : "")?.[1] ?? 3);
        return JSON.stringify({characters: Array.from({length: count}, (_, i) => dummyCharacter(i + 1))});
    }
    if (system.includes("changed character")) {
        return JSON.stringify({...dummyCharacter(0), name: "Changed dummy"});
    }
    return "A dummy answer";
};

/** Scripted replies are queued on the handle, so the same one must be reused between generations. */
const fauxHandles = new Map<string, FauxProviderHandle>();

const resolveFaux = (connection: Selectable<Connection>): ResolvedModel => {
    let faux = fauxHandles.get(connection.id);
    if (!faux) {
        faux = fauxProvider({provider: connection.id, tokensPerSecond: 40});
        fauxHandles.set(connection.id, faux);
    }
    const handle = faux;

    return {
        provider: handle.provider,
        model: handle.getModel(),
        prepare: context => {
            // Utility completions have no tools and a long prompt, which is too much to echo back at 40 tokens/s.
            if (!context.tools) {
                handle.setResponses([fauxAssistantMessage(dummyUtilityAnswer(context))]);
                return;
            }
            const last = context.messages.at(-1);
            const prompt = last?.role === "user" && typeof last.content === "string" ? last.content : "";
            handle.setResponses([
                fauxAssistantMessage([
                    fauxThinking(`The user wrote ${prompt.length} characters. I am only a dummy, so I will say so.`),
                    fauxText(
                        `This is a dummy reply to "${prompt}". Pick another connection in the settings to talk to a real model.`
                    )
                ])
            ]);
        }
    };
};
