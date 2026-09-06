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
import {opencodeGoProvider} from "@earendil-works/pi-ai/providers/opencode-go";
import type {Selectable} from "kysely";

import type {Connection} from "../db/schema.ts";

export type ConnectionField = "baseUrl" | "model" | "apiKey" | "thinking" | "vision";

/**
 * The pi-ai providers with a fixed catalog of models behind an API key, keyed by the connection's provider value. Adding
 * one of the many others pi-ai ships is an entry here.
 */
const hostedProviders: Record<string, {label: string; create: () => Provider}> = {
    openai: {label: "OpenAI", create: openaiProvider},
    anthropic: {label: "Anthropic", create: anthropicProvider},
    "opencode-go": {label: "OpenCode Go", create: opencodeGoProvider}
};

/** Display name and the connection fields each provider actually uses, for the settings UI, in the order to offer them. */
export const providerInfo: Record<string, {label: string; fields: ConnectionField[]}> = {
    llamacpp: {label: "llama.cpp", fields: ["baseUrl", "model", "thinking", "vision"]},
    ...Object.fromEntries(
        Object.entries(hostedProviders).map(([id, {label}]) => [
            id,
            {label, fields: ["model", "apiKey", "thinking"] satisfies ConnectionField[]}
        ])
    ),
    faux: {label: "Dummy", fields: []}
};

/** A connection with a provider this version does not know, e.g. from a newer database, still shows up in the settings. */
export const providerLabel = (provider: string): string => providerInfo[provider]?.label ?? provider;

const hostedInstances = new Map<string, Provider>();

/** The models a hosted provider offers, for picking one, or undefined for providers that are asked instead. */
export const hostedModels = (provider: string): readonly Model<Api>[] | undefined =>
    hostedProvider(provider)?.getModels();

const hostedProvider = (provider: string): Provider | undefined => {
    const hosted = hostedProviders[provider];
    if (!hosted) {
        return undefined;
    }
    let instance = hostedInstances.get(provider);
    if (!instance) {
        instance = hosted.create();
        hostedInstances.set(provider, instance);
    }
    return instance;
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
        case "faux":
            return resolveFaux(connection);
        default: {
            const provider = hostedProvider(connection.provider);
            if (!provider) {
                throw new Error(`Unknown provider "${connection.provider}".`);
            }
            return resolveHosted(provider, connection);
        }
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

/** Where llama.cpp usually listens: its long-standing default port and the one it is moving to. */
export const defaultLlamacppUrls = ["http://localhost:8080", "http://localhost:9931"];

export type LoadedModel = {modelId: string; contextWindow: number | undefined};

/** A model a llama.cpp server offers. */
export type LlamacppModel = {
    id: string;
    /** A shorter name the server accepts in place of the id, when it has one configured. */
    alias: string | undefined;
    /** Undefined for a router's unloaded model without an explicit size, which the server only knows once it loads it. */
    contextWindow: number | undefined;
    /** Whether the server says the model takes images; undefined when it does not say. */
    vision: boolean | undefined;
};

/** How long a llama.cpp server gets to answer whether it is there. Local servers answer at once or not at all. */
const probeTimeoutMs = 3000;

/** The OpenAI-compatible endpoints live under /v1, which users should not have to know about. */
const llamacppApiUrl = (baseUrl: string): string => `${baseUrl.trim().replace(/\/+$/, "")}/v1`;

/** What llama.cpp's model listing looks like, in its single-model mode and its router mode. */
type LlamacppModelEntry = {
    id: string;
    aliases?: string[];
    /** Only for a loaded model, with the context size the server was started with. */
    meta?: {n_ctx?: number};
    /** Router mode: the launch arguments for the model, which is where the context size is before it is loaded. */
    status?: {value?: string; args?: string[]};
    architecture?: {input_modalities?: string[]};
};

const toLlamacppModel = (entry: LlamacppModelEntry): LlamacppModel => {
    const args = entry.status?.args ?? [];
    const ctxSizeArg = Number(args[args.indexOf("--ctx-size") + 1]);
    const modalities = entry.architecture?.input_modalities;
    return {
        id: entry.id,
        alias: entry.aliases?.[0],
        contextWindow: entry.meta?.n_ctx ?? (ctxSizeArg > 0 ? ctxSizeArg : undefined),
        vision: modalities ? modalities.includes("image") : undefined
    };
};

/**
 * Asks a llama.cpp server which models it offers: the one it was started with, or several in its router mode, which loads
 * them as they are requested. The context sizes come from the server too, so the user never configures them. Rejects
 * when the server is not there or has nothing.
 */
export const probeLlamacpp = async (baseUrl: string, signal?: AbortSignal): Promise<LlamacppModel[]> => {
    const timeout = AbortSignal.timeout(probeTimeoutMs);
    let response: Response;
    try {
        response = await fetch(`${llamacppApiUrl(baseUrl)}/models`, {
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout
        });
    } catch (error) {
        if (signal?.aborted) {
            throw error;
        }
        // Chromium only says "Failed to fetch" about a connection that was refused or timed out.
        throw new Error(`No llama.cpp server answered at ${baseUrl.trim()}.`);
    }
    if (!response.ok) {
        throw new Error(`Listing models failed with HTTP ${response.status}.`);
    }
    const body = (await response.json()) as {data?: LlamacppModelEntry[]};
    const models = (body.data ?? []).map(toLlamacppModel);
    if (models.length === 0) {
        throw new Error("The server has no model.");
    }
    return models;
};

const resolveLlamacpp = async (connection: Selectable<Connection>, signal: AbortSignal): Promise<ResolvedModel> => {
    if (connection.baseUrl === null || connection.baseUrl === "") {
        throw new Error("No server URL is configured for the connection.");
    }
    const baseUrl = llamacppApiUrl(connection.baseUrl);
    const offered = await probeLlamacpp(connection.baseUrl, signal);
    const configured =
        connection.model === null || connection.model.trim() === "" ? undefined : connection.model.trim();
    let modelId: string;
    let fullId: string;
    let contextWindow: number | undefined;
    if (configured) {
        // A model the server does not list is still requested by that name, e.g. when the server was restarted with others.
        const match = offered.find(model => model.id === configured || model.alias === configured);
        modelId = configured;
        fullId = match?.id ?? configured;
        contextWindow = match?.contextWindow;
    } else if (offered.length === 1) {
        ({id: modelId, contextWindow} = offered[0]!);
        fullId = modelId;
    } else {
        throw new Error("The server offers several models. Pick one for the connection in the settings.");
    }

    const model: Model<"openai-completions"> = {
        id: modelId,
        // The full id when the connection names the model by its alias, so both are known, see ActiveModel.modelNames.
        name: fullId,
        api: "openai-completions",
        provider: connection.id,
        baseUrl,
        reasoning: true,
        // The server does not say whether the loaded model has a vision projector, so the user tells us.
        input: connection.vision === 1 ? ["text", "image"] : ["text"],
        cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0},
        // pi-ai only carries the size along, so 0 stands for unknown, see ActiveModel.
        contextWindow: contextWindow ?? 0,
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
