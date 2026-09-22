import type {Api, Model, Provider} from "@earendil-works/pi-ai";
import {anthropicProvider} from "@earendil-works/pi-ai/providers/anthropic";
import {deepseekProvider} from "@earendil-works/pi-ai/providers/deepseek";
import {googleProvider} from "@earendil-works/pi-ai/providers/google";
import {mistralProvider} from "@earendil-works/pi-ai/providers/mistral";
import {moonshotaiProvider} from "@earendil-works/pi-ai/providers/moonshotai";
import {moonshotaiCnProvider} from "@earendil-works/pi-ai/providers/moonshotai-cn";
import {openaiProvider} from "@earendil-works/pi-ai/providers/openai";
import {opencodeGoProvider} from "@earendil-works/pi-ai/providers/opencode-go";
import {openrouterProvider} from "@earendil-works/pi-ai/providers/openrouter";
import {xaiProvider} from "@earendil-works/pi-ai/providers/xai";
import type {Selectable} from "kysely";

import type {Connection} from "../db/schema.ts";

import type {ResolvedModel, ResolveModel} from "./ResolvedModel.ts";
import {resolveFaux} from "./fauxConnection.ts";
import {koboldcppServer} from "./koboldcpp.ts";
import {llamacppServer} from "./llamacpp.ts";
import {type LocalServer, resolveLocal} from "./localServer.ts";
import {resolveOpenaiCompatible} from "./openaiCompatibleServer.ts";
import {audiocppServer} from "./tts/audiocpp.ts";

export type ConnectionField = "baseUrl" | "model" | "apiKey" | "voice" | "thinking" | "vision";

/** The chat servers the user runs themselves, keyed by the connection's provider value. */
const localServers: Record<string, LocalServer> = {llamacpp: llamacppServer, koboldcpp: koboldcppServer};

/** The text-to-speech servers the user runs themselves, keyed the same way. */
const ttsServers: Record<string, LocalServer> = {audiocpp: audiocppServer};

/** The server behind a connection, for probing it in the settings, or undefined for the providers that are not local. */
export const localServer = (provider: string): LocalServer | undefined =>
    localServers[provider] ?? ttsServers[provider];

/** Any other service speaking the OpenAI chat completions protocol, configured by URL and model name. */
export const compatibleProvider = "openai-compatible";

/** Any other service speaking the OpenAI speech protocol, configured by URL, model and voice name. */
export const compatibleTtsProvider = "openai-compatible-tts";

/** Tones in place of speech, for trying the reading aloud without a voice model, like the faux text provider. */
export const fauxTtsProvider = "faux-tts";

/**
 * The pi-ai providers with a fixed catalog of models behind an API key, keyed by the connection's provider value. Adding
 * one of the many others pi-ai ships is an entry here.
 */
const hostedProviders: Record<string, {label: string; create: () => Provider}> = {
    anthropic: {label: "Anthropic", create: anthropicProvider},
    openai: {label: "OpenAI", create: openaiProvider},
    deepseek: {label: "DeepSeek", create: deepseekProvider},
    google: {label: "Google Gemini", create: googleProvider},
    xai: {label: "xAI", create: xaiProvider},
    moonshotai: {label: "Moonshot AI", create: moonshotaiProvider},
    "moonshotai-cn": {label: "Moonshot AI (China)", create: moonshotaiCnProvider},
    mistral: {label: "Mistral", create: mistralProvider},
    openrouter: {label: "OpenRouter", create: openrouterProvider},
    "opencode-go": {label: "OpenCode Go", create: opencodeGoProvider}
};

/** The heading a provider is listed under when picking one. The speech providers have a heading of their own. */
export type ProviderGroup = "local" | "hosted" | "other" | "tts";

export type ConnectionType = Selectable<Connection>["type"];

/** The type of connection a provider makes, from the heading it is listed under. */
export const providerType = (group: ProviderGroup): ConnectionType => (group === "tts" ? "tts" : "text");

/**
 * Group and the connection fields each provider actually uses, for the settings UI, in the order to offer them. The
 * label is the product's name; the providers without one are named by the UI in its language.
 */
export const providerInfo: Record<string, {label?: string; group: ProviderGroup; fields: ConnectionField[]}> = {
    llamacpp: {label: llamacppServer.label, group: "local", fields: ["baseUrl", "model", "thinking", "vision"]},
    // No model field: it serves one model at a time, so the probe already knows which.
    koboldcpp: {label: koboldcppServer.label, group: "local", fields: ["baseUrl", "thinking", "vision"]},
    ...Object.fromEntries(
        Object.entries(hostedProviders).map(([id, {label}]) => [
            id,
            {label, group: "hosted", fields: ["model", "apiKey", "thinking"] satisfies ConnectionField[]}
        ])
    ),
    [compatibleProvider]: {group: "other", fields: ["baseUrl", "model", "apiKey", "thinking", "vision"]},
    faux: {group: "other", fields: []},
    audiocpp: {label: audiocppServer.label, group: "tts", fields: ["baseUrl", "model"]},
    [compatibleTtsProvider]: {group: "tts", fields: ["baseUrl", "model", "apiKey", "voice"]},
    [fauxTtsProvider]: {group: "tts", fields: []}
};

/** The local servers to look for while the provider list is shown, so a running one can be picked directly. */
export const probedServers: {provider: string; server: LocalServer; group: ProviderGroup}[] = [
    ...Object.entries(localServers).map(([provider, server]) => ({provider, server, group: "local" as const})),
    ...Object.entries(ttsServers).map(([provider, server]) => ({provider, server, group: "tts" as const}))
];

/**
 * Whether a connection is only known to work once a request has gone through: local servers are already reached when
 * their model is resolved, and the dummy has nothing to reach.
 */
export const testsWithRequest = (provider: string): boolean => !localServers[provider] && provider !== "faux";

/**
 * The product's name, or the provider id itself for the ones without one and for a provider this version does not
 * know, e.g. from a newer database, which still shows up in the settings.
 */
export const providerLabel = (provider: string): string => providerInfo[provider]?.label ?? provider;

/**
 * Catalog entries that do not answer a chat: OpenRouter's :batch variants reply whenever they get around to it, and
 * Google lists its research, computer-use, image, live-audio and robotics models next to the chat ones.
 */
const nonChatModel = /:batch$|deep-research|computer-use|-image\b|-live\b|robotics/;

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
        catalog = instance.getModels().filter(model => !nonChatModel.test(model.id));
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
    if (connection.type === "tts") {
        throw new Error("A text-to-speech connection cannot generate replies.");
    }
    const local = localServers[connection.provider];
    if (local) {
        return resolveLocal(local, connection, signal);
    }
    if (connection.provider === "faux") {
        return resolveFaux(connection);
    }
    if (connection.provider === compatibleProvider) {
        return resolveOpenaiCompatible(connection);
    }
    const provider = hostedProvider(connection.provider);
    if (!provider) {
        throw new Error(`Unknown provider "${connection.provider}".`);
    }
    return resolveHosted(provider, connection);
};

const resolveHosted = (provider: Provider, connection: Selectable<Connection>): ResolvedModel => {
    const modelId = connection.model?.trim();
    if (!modelId) {
        throw new Error("No model is configured for the connection.");
    }
    const catalog = provider.getModels();
    const model = catalog.find(candidate => candidate.id === modelId) ?? catalogLookalike(catalog, modelId);
    if (!model) {
        throw new Error(`${provider.name} has no models to base "${modelId}" on.`);
    }
    return {provider, model};
};

/**
 * A model typed in rather than picked, e.g. one newer than pi-ai's catalog, shaped like the catalog model whose id it
 * shares the most of. A new version tends to keep its predecessor's API quirks, and its context size is at least a guess.
 */
const catalogLookalike = (catalog: readonly Model<Api>[], modelId: string): Model<Api> | undefined => {
    let template: Model<Api> | undefined;
    let longest = 0;
    for (const candidate of catalog) {
        const shared = commonPrefixLength(candidate.id, modelId);
        if (shared > longest) {
            longest = shared;
            template = candidate;
        }
    }
    return template && {...template, id: modelId, name: modelId};
};

const commonPrefixLength = (a: string, b: string): number => {
    let length = 0;
    while (length < a.length && length < b.length && a[length] === b[length]) {
        length++;
    }
    return length;
};
