import {createProvider, type Model} from "@earendil-works/pi-ai";
import {openAICompletionsApi} from "@earendil-works/pi-ai/api/openai-completions.lazy";
import type {Selectable} from "kysely";

import type {Connection} from "../db/schema.ts";

import type {PayloadFeatures, ResolvedModel} from "./ResolvedModel.ts";

/** A model a local server offers. */
export type LocalModel = {
    id: string;
    /** A shorter name the server accepts in place of the id, when it has one. */
    alias: string | undefined;
    /** Undefined for a model the server does not know the size of yet, like a router's before it loads it. */
    contextWindow: number | undefined;
    /** Whether the server says the model takes images; undefined when it does not say. */
    vision: boolean | undefined;
    /** Whether the server can keep thinking out of the prose; undefined when it does not say. */
    thinking: boolean | undefined;
};

/** An OpenAI-compatible server the user runs themselves, which is asked what it has instead of being configured. */
export type LocalServer = {
    label: string;
    /** Where it usually listens, probed when the setup page opens. */
    defaultUrls: string[];
    /** Shown under the server URL field. */
    hint: string;
    /** What the server offers, rejecting when it is not there or has nothing. */
    probe: (baseUrl: string, signal?: AbortSignal) => Promise<LocalModel[]>;
    /** How the chat server takes its prompts; not for the speech servers. */
    features?: PayloadFeatures;
};

/** How long a local server gets to answer whether it is there. Local servers answer at once or not at all. */
const probeTimeoutMs = 3000;

export const trimUrl = (baseUrl: string): string => baseUrl.trim().replace(/\/+$/, "");

/** The OpenAI-compatible endpoints live under /v1, which users should not have to know about. */
const localApiUrl = (baseUrl: string): string => `${trimUrl(baseUrl)}/v1`;

/**
 * Asks a server for JSON from one of its endpoints, with a server that is not there as the message the user sees. Only
 * the caller's abort propagates; the timeout becomes that message too.
 */
export const serverAsker =
    (baseUrl: string, label: string, signal?: AbortSignal) =>
    async <T>(path: string): Promise<T> => {
        const timeout = AbortSignal.timeout(probeTimeoutMs);
        let response: Response;
        try {
            response = await fetch(`${trimUrl(baseUrl)}${path}`, {
                signal: signal ? AbortSignal.any([signal, timeout]) : timeout
            });
        } catch (error) {
            if (signal?.aborted) {
                throw error;
            }
            // Chromium only says "Failed to fetch" about a connection that was refused or timed out.
            throw new Error(`No ${label} server answered at ${trimUrl(baseUrl)}.`, {cause: error});
        }
        if (!response.ok) {
            throw new Error(`The server answered HTTP ${response.status} for ${path}.`);
        }
        return (await response.json()) as T;
    };

/** Asks the server what it serves and builds a pi-ai provider for it, since local servers are not in pi-ai's catalog. */
export const resolveLocal = async (
    server: LocalServer,
    connection: Selectable<Connection>,
    signal: AbortSignal
): Promise<ResolvedModel> => {
    if (connection.baseUrl === null || connection.baseUrl === "") {
        throw new Error("No server URL is configured for the connection.");
    }
    const baseUrl = localApiUrl(connection.baseUrl);
    const offered = await server.probe(connection.baseUrl, signal);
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
        const only = offered[0]!;
        // The alias, since the server takes either and the model profile patterns are written for the shorter name.
        modelId = only.alias ?? only.id;
        fullId = only.id;
        contextWindow = only.contextWindow;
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
        // The server does not always say whether the loaded model can see, so the user tells us.
        input: connection.vision === 1 ? ["text", "image"] : ["text"],
        cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0},
        // pi-ai only carries the size along, so 0 stands for unknown, see ActiveModel.
        contextWindow: contextWindow ?? 0,
        maxTokens: 8192,
        compat: {
            supportsDeveloperRole: false,
            supportsReasoningEffort: false,
            // Local servers toggle thinking per request through the chat template, and then return it separately as
            // reasoning_content whatever their own default is.
            thinkingFormat: "chat-template",
            chatTemplateKwargs: {enable_thinking: {$var: "thinking.enabled"}}
        }
    };
    const provider = createProvider({
        id: connection.id,
        name: connection.name,
        baseUrl,
        // pi-ai's OpenAI client refuses to run without some key, so local servers get a placeholder they'll ignore.
        auth: {apiKey: {name: connection.name, resolve: async () => ({auth: {apiKey: "none"}})}},
        models: [model],
        api: openAICompletionsApi()
    });
    return {provider, model, features: server.features};
};
