import {type Context, createModels} from "@earendil-works/pi-ai";
import type {Selectable} from "kysely";

import {getLogger} from "../app/logging.ts";
import {errorMessage} from "../data/errors.ts";
import type {Database} from "../db/Database.ts";
import type {Connection} from "../db/schema.ts";

import {
    type LoadedModel,
    noPayloadFeatures,
    type PayloadFeatures,
    type ResolvedModel,
    type ResolveModel
} from "./ResolvedModel.ts";
import {readApiKey} from "./apiKeys.ts";
import {resolveModel as resolveConfiguredModel, testsWithRequest} from "./connections.ts";

const log = getLogger("llm");

const noConnectionError = "No active connection. Pick one in the settings.";

export type ActiveModel =
    | {
          connection: Selectable<Connection>;
          modelId: string;
          /** The id plus any other name the model goes by, like a llama.cpp alias, for matching model profiles. */
          modelNames: string[];
          /** Undefined when the provider does not know it, e.g. llama.cpp's router before it has loaded the model. */
          contextWindow: number | undefined;
          /** Whether images attached to messages reach the model. */
          acceptsImages: boolean;
          features: PayloadFeatures;
          error?: undefined;
      }
    | {
          connection: Selectable<Connection> | undefined;
          modelId?: undefined;
          modelNames?: undefined;
          contextWindow?: undefined;
          acceptsImages?: undefined;
          features?: undefined;
          error: string;
      };

/**
 * Which model the active connection serves, resolved once and reused, since llama.cpp has to be asked over the network.
 * Watches the settings and connections so a swapped connection resolves again on its own. Components observe it through
 * useActiveModel(), which re-renders them when the model is forgotten, and the Llm asks it before each request.
 */
export class ActiveModelStore {
    private readonly db: Database;
    private readonly resolveModel: ResolveModel;
    private readonly models = createModels();
    private readonly listeners = new Set<() => void>();
    /** Both keyed on the connection row, so a changed connection resolves again. */
    private resolvedCache: {key: string; promise: Promise<ResolvedModel>} | undefined;
    private activeModelCache: {key: string; promise: Promise<ActiveModel>} | undefined;
    /** Bumped whenever the model is forgotten, as the store snapshot for useSyncExternalStore. */
    private currentVersion = 0;

    constructor(db: Database, resolveModel: ResolveModel = resolveConfiguredModel) {
        this.db = db;
        this.resolveModel = resolveModel;
        db.tableChanges.subscribe(["connection", "setting"], () => {
            // The setting row also carries the theme, so only an actual change of connection drops the model.
            if (this.activeModelCache && this.activeModelCache.key !== this.connectionKey()) {
                this.forget();
            }
        });
    }

    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    get version(): number {
        return this.currentVersion;
    }

    /** The connection the settings point at, if it still exists. */
    connection(): Selectable<Connection> | undefined {
        const {activeConnectionId} = this.db.findUnique(this.db.query.selectFrom("setting").selectAll());
        if (activeConnectionId === null) {
            return undefined;
        }
        return this.db.findOne(this.db.query.selectFrom("connection").selectAll().where("id", "=", activeConnectionId));
    }

    /**
     * The model the active connection would use right now. Never rejects, failures come back as the error variant. The
     * same promise is returned as long as the connection is unchanged, so components can read it with React's use().
     */
    promise(): Promise<ActiveModel> {
        const connection = this.connection();
        const key = JSON.stringify(connection ?? null);
        if (this.activeModelCache?.key !== key) {
            const promise = connection
                ? this.resolve(connection, new AbortController().signal).then(
                      (resolved): ActiveModel => ({
                          connection,
                          modelId: resolved.model.id,
                          modelNames: [...new Set([resolved.model.id, resolved.model.name])],
                          contextWindow: resolved.model.contextWindow || undefined,
                          acceptsImages: resolved.model.input.includes("image"),
                          features: resolved.features ?? noPayloadFeatures
                      }),
                      (error: unknown): ActiveModel => ({connection, error: errorMessage(error)})
                  )
                : Promise.resolve<ActiveModel>({connection, error: noConnectionError});
            this.activeModelCache = {key, promise};
        }
        return this.activeModelCache.promise;
    }

    /**
     * The active connection with its provider and model, for making a request. Rejects when there is no connection or
     * the model cannot be resolved.
     */
    async resolveActive(signal: AbortSignal): Promise<{connection: Selectable<Connection>; resolved: ResolvedModel}> {
        const connection = this.connection();
        if (!connection) {
            throw new Error(noConnectionError);
        }
        return {connection, resolved: await this.resolve(connection, signal)};
    }

    /**
     * Checks a connection before it is saved: resolves its model, which for llama.cpp means reaching the server, and asks
     * hosted providers for a few tokens since a bad key or model only shows up on an actual request. Costs a fraction of a
     * cent there. Rejects with the reason.
     */
    async testConnection(connection: Selectable<Connection>, signal: AbortSignal): Promise<LoadedModel> {
        const resolved = await this.resolveModel(connection, signal);
        if (testsWithRequest(connection.provider)) {
            this.models.setProvider(resolved.provider);
            const context: Context = {
                messages: [{role: "user", content: "Reply with the word OK.", timestamp: Date.now()}]
            };
            const events = this.models.streamSimple(resolved.model, context, {
                signal,
                apiKey: await readApiKey(connection.apiKey),
                maxTokens: 8
            });
            // The stream has to be read to the end for the result to be there; what it says does not matter.
            for await (const event of events) {
                void event;
            }
            const message = await events.result();
            if (message.stopReason === "error" || message.stopReason === "aborted") {
                throw new Error(message.errorMessage ?? "The request failed.");
            }
        }
        log.info("Connection test passed for {model} from the {provider} connection", {
            model: resolved.model.id,
            provider: connection.provider
        });
        return {modelId: resolved.model.id, contextWindow: resolved.model.contextWindow || undefined};
    }

    /**
     * Drops the cached model so it is asked for again, and tells the components. Used to retry after a failure and when a
     * request failed, in case the server has switched models since.
     */
    forget(): void {
        this.resolvedCache = undefined;
        this.activeModelCache = undefined;
        this.currentVersion++;
        for (const listener of this.listeners) {
            listener();
        }
    }

    private connectionKey(): string {
        return JSON.stringify(this.connection() ?? null);
    }

    /** A failed resolution is not kept, so the next call asks again. */
    private resolve(connection: Selectable<Connection>, signal: AbortSignal): Promise<ResolvedModel> {
        const key = JSON.stringify(connection);
        if (this.resolvedCache?.key !== key) {
            const promise = this.resolveModel(connection, signal);
            this.resolvedCache = {key, promise};
            promise.then(
                ({model}) =>
                    log.info("Using {model} from the {provider} connection, context {context}", {
                        model: model.id,
                        provider: connection.provider,
                        context: model.contextWindow ? `${model.contextWindow} tokens` : "unknown"
                    }),
                () => {
                    if (this.resolvedCache?.promise === promise) {
                        this.resolvedCache = undefined;
                    }
                }
            );
        }
        return this.resolvedCache.promise;
    }
}
