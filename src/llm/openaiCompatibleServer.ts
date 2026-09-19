import {createProvider, type Model} from "@earendil-works/pi-ai";
import {openAICompletionsApi} from "@earendil-works/pi-ai/api/openai-completions.lazy";
import type {Selectable} from "kysely";

import type {Connection} from "../db/schema.ts";

import type {ResolvedModel} from "./ResolvedModel.ts";
import {readApiKey} from "./apiKeys.ts";
import {trimUrl} from "./localServer.ts";

/**
 * Builds a pi-ai provider for a service with an OpenAI-style chat completions API that is not in pi-ai's catalog, from
 * the URL and model name the user entered. Nothing is asked of the server first: hosted ones often need the key for their
 * model listing, and a bad URL or model shows up on the first request anyway.
 */
export const resolveOpenaiCompatible = (connection: Selectable<Connection>): ResolvedModel => {
    if (connection.baseUrl === null || connection.baseUrl.trim() === "") {
        throw new Error("No server URL is configured for the connection.");
    }
    const modelId = connection.model?.trim();
    if (!modelId) {
        throw new Error("No model is configured for the connection.");
    }
    const baseUrl = trimUrl(connection.baseUrl);
    const model: Model<"openai-completions"> = {
        id: modelId,
        name: modelId,
        api: "openai-completions",
        provider: connection.id,
        baseUrl,
        reasoning: true,
        input: connection.vision === 1 ? ["text", "image"] : ["text"],
        cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0},
        // pi-ai only carries the size along, so 0 stands for unknown, see ActiveModel.
        contextWindow: 0,
        maxTokens: 8192
        // No compat: pi-ai recognizes the well-known services from the URL and applies their quirks itself.
    };
    const provider = createProvider({
        id: connection.id,
        name: connection.name,
        baseUrl,
        // pi-ai's OpenAI client refuses to run without some key, so keyless servers get a placeholder they ignore.
        auth: {
            apiKey: {
                name: connection.name,
                resolve: async () => ({auth: {apiKey: (await readApiKey(connection.apiKey)) ?? "none"}})
            }
        },
        models: [model],
        api: openAICompletionsApi()
    });
    return {provider, model};
};
