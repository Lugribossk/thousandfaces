import type {Api, Model, Provider} from "@earendil-works/pi-ai";
import {anthropicProvider} from "@earendil-works/pi-ai/providers/anthropic";
import {openaiProvider} from "@earendil-works/pi-ai/providers/openai";
import {opencodeGoProvider} from "@earendil-works/pi-ai/providers/opencode-go";
import type {Selectable} from "kysely";

import type {Connection} from "../db/schema.ts";

import type {ResolvedModel, ResolveModel} from "./ResolvedModel.ts";
import {resolveFaux} from "./fauxConnection.ts";
import {resolveLlamacpp} from "./llamacpp.ts";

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
