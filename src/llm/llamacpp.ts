import {createProvider, type Model} from "@earendil-works/pi-ai";
import {openAICompletionsApi} from "@earendil-works/pi-ai/api/openai-completions.lazy";
import type {Selectable} from "kysely";

import type {Connection} from "../db/schema.ts";

import type {ResolvedModel} from "./ResolvedModel.ts";

/** Where llama.cpp usually listens: its long-standing default port and the one it is moving to. */
export const defaultLlamacppUrls = ["http://localhost:8080", "http://localhost:9931"];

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
        throw new Error(`No llama.cpp server answered at ${baseUrl.trim()}.`, {cause: error});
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

/** Asks the server what it serves and builds a pi-ai provider for it, since llama.cpp is not in pi-ai's catalog. */
export const resolveLlamacpp = async (
    connection: Selectable<Connection>,
    signal: AbortSignal
): Promise<ResolvedModel> => {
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
