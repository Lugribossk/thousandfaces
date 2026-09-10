import type {Api, Model, Provider} from "@earendil-works/pi-ai";
import {anthropicProvider} from "@earendil-works/pi-ai/providers/anthropic";
import {openaiProvider} from "@earendil-works/pi-ai/providers/openai";
import {opencodeGoProvider} from "@earendil-works/pi-ai/providers/opencode-go";
import {openrouterProvider} from "@earendil-works/pi-ai/providers/openrouter";
import type {Selectable} from "kysely";

import type {Connection} from "../db/schema.ts";

import type {ResolvedModel, ResolveModel} from "./ResolvedModel.ts";
import {resolveFaux} from "./fauxConnection.ts";
import {koboldcppServer} from "./koboldcpp.ts";
import {llamacppServer} from "./llamacpp.ts";
import {type LocalServer, resolveLocal} from "./localServer.ts";

export type ConnectionField = "baseUrl" | "model" | "apiKey" | "thinking" | "vision";

/** The servers the user runs themselves, keyed by the connection's provider value. */
const localServers: Record<string, LocalServer> = {llamacpp: llamacppServer, koboldcpp: koboldcppServer};

/** The server behind a connection, for probing it in the settings, or undefined for the providers that are not local. */
export const localServer = (provider: string): LocalServer | undefined => localServers[provider];

/**
 * The pi-ai providers with a fixed catalog of models behind an API key, keyed by the connection's provider value. Adding
 * one of the many others pi-ai ships is an entry here.
 */
const hostedProviders: Record<string, {label: string; create: () => Provider}> = {
    openai: {label: "OpenAI", create: openaiProvider},
    anthropic: {label: "Anthropic", create: anthropicProvider},
    openrouter: {label: "OpenRouter", create: openrouterProvider},
    "opencode-go": {label: "OpenCode Go", create: opencodeGoProvider}
};

/** Display name and the connection fields each provider actually uses, for the settings UI, in the order to offer them. */
export const providerInfo: Record<string, {label: string; fields: ConnectionField[]}> = {
    llamacpp: {label: llamacppServer.label, fields: ["baseUrl", "model", "thinking", "vision"]},
    // No model field: it serves one model at a time, so the probe already knows which.
    koboldcpp: {label: koboldcppServer.label, fields: ["baseUrl", "thinking", "vision"]},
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
const hostedCatalogs = new Map<string, readonly Model<Api>[]>();

/**
 * The models a hosted provider offers, for picking one, or undefined for providers that are asked instead. Kept per
 * provider so the array stays the same one across renders.
 */
export const hostedModels = (provider: string): readonly Model<Api>[] | undefined => {
    const instance = hostedProvider(provider);
    if (!instance) {
        return undefined;
    }
    let catalog = hostedCatalogs.get(provider);
    if (!catalog) {
        // OpenRouter lists a :batch variant of many models, which answers whenever it gets around to it, not to a chat.
        catalog = instance.getModels().filter(model => !model.id.endsWith(":batch"));
        hostedCatalogs.set(provider, catalog);
    }
    return catalog;
};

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
    const local = localServers[connection.provider];
    if (local) {
        return resolveLocal(local, connection, signal);
    }
    if (connection.provider === "faux") {
        return resolveFaux(connection);
    }
    const provider = hostedProvider(connection.provider);
    if (!provider) {
        throw new Error(`Unknown provider "${connection.provider}".`);
    }
    return resolveHosted(provider, connection);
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
