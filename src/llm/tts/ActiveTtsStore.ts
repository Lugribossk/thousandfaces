import type {Selectable} from "kysely";

import {getLogger} from "../../app/logging.ts";
import type {Database} from "../../db/Database.ts";
import type {Connection} from "../../db/schema.ts";

import type {ResolvedTts, ResolveTts} from "./ResolvedTts.ts";
import {resolveTts as resolveConfiguredTts} from "./ttsConnections.ts";

const log = getLogger("tts");

const noConnectionError = "No active text-to-speech connection. Pick one in the settings.";

/** The promise's outcome, unless the signal is aborted first, which rejects with its reason. */
const untilAborted = <T>(promise: Promise<T>, signal: AbortSignal): Promise<T> =>
    new Promise<T>((resolve, reject) => {
        const abort = () => reject(signal.reason instanceof Error ? signal.reason : new Error("Stopped."));
        if (signal.aborted) {
            abort();
            return;
        }
        signal.addEventListener("abort", abort, {once: true});
        promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
    });

/**
 * The text-to-speech connection the settings point at, resolved once and reused, the way ActiveModelStore does it for
 * the language model. The Tts asks it before each request, and components reach it through useActiveTtsStore() to test
 * connections and transcribe clips.
 */
export class ActiveTtsStore {
    private readonly db: Database;
    private readonly resolveTts: ResolveTts;
    private readonly listeners = new Set<() => void>();
    /** Keyed on the connection row, so a changed connection resolves again. */
    private resolvedCache: {key: string; promise: Promise<ResolvedTts>} | undefined;
    /** The connection row as last seen, so only an actual change of it tells the components. */
    private connectionKey: string;
    /** Bumped whenever the connection changes or is forgotten, as the store snapshot for useSyncExternalStore. */
    private currentVersion = 0;

    constructor(db: Database, resolveTts: ResolveTts = resolveConfiguredTts) {
        this.db = db;
        this.resolveTts = resolveTts;
        this.connectionKey = this.currentConnectionKey();
        db.tableChanges.subscribe(["connection", "setting"], () => {
            // The setting row also carries the volume and theme, which change nothing here.
            const key = this.currentConnectionKey();
            if (key !== this.connectionKey) {
                this.connectionKey = key;
                this.forget();
            }
        });
    }

    private currentConnectionKey(): string {
        return JSON.stringify(this.connection() ?? null);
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
        const {activeTtsConnectionId} = this.db.findUnique(this.db.query.selectFrom("setting").selectAll());
        if (activeTtsConnectionId === null) {
            return undefined;
        }
        return this.db.findOne(
            this.db.query.selectFrom("connection").selectAll().where("id", "=", activeTtsConnectionId)
        );
    }

    /**
     * The active connection ready for a request. Rejects when there is none or it cannot be reached, or when the signal
     * is aborted while it is being reached, which leaves the shared resolution going for the other callers.
     */
    async resolveActive(signal: AbortSignal): Promise<{connection: Selectable<Connection>; resolved: ResolvedTts}> {
        const connection = this.connection();
        if (!connection) {
            throw new Error(noConnectionError);
        }
        return {connection, resolved: await untilAborted(this.resolve(connection), signal)};
    }

    /**
     * Checks a connection before it is saved by resolving it and asking for a short phrase, which is where a bad key,
     * model or voice shows up. Resolves with the phrase as WAV so the caller can play it.
     */
    async testConnection(connection: Selectable<Connection>, signal: AbortSignal): Promise<Uint8Array> {
        const resolved = await this.resolveTts(connection, signal);
        const wav = await resolved.synthesize(
            {text: "Hello, this is a test.", language: "en", voice: {kind: "default"}, seed: 1},
            signal
        );
        log.info("Connection test passed for {model} from the {provider} connection", {
            model: resolved.modelId,
            provider: connection.provider
        });
        return wav;
    }

    /** Drops the cached connection so it is resolved again, and tells the components. */
    forget(): void {
        this.resolvedCache = undefined;
        this.currentVersion++;
        for (const listener of this.listeners) {
            listener();
        }
    }

    /**
     * A failed resolution is not kept, so the next call asks again. Resolved with a signal of its own rather than the
     * first caller's, since the promise is shared with the callers that come after.
     */
    private resolve(connection: Selectable<Connection>): Promise<ResolvedTts> {
        const key = JSON.stringify(connection);
        if (this.resolvedCache?.key !== key) {
            const promise = this.resolveTts(connection, new AbortController().signal);
            this.resolvedCache = {key, promise};
            promise.then(
                ({modelId}) =>
                    log.info("Speaking with {model} from the {provider} connection", {
                        model: modelId,
                        provider: connection.provider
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
