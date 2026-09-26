import {getLogger} from "../app/logging.ts";
import {errorMessage} from "../data/errors.ts";
import type {Database} from "../db/Database.ts";
import type {InstallPlan, ServerApi, ServerState} from "../electron/api.ts";

import type {ActiveModelStore} from "./ActiveModelStore.ts";
import {llamacppServer} from "./llamacpp.ts";
import {managedBaseUrl, modelTiers, serveArgs} from "./llamacppSetup.ts";

const log = getLogger("llm");

/** How often to ask a starting server whether it has its model loaded. The first start downloads gigabytes. */
const readyPollIntervalMs = 2000;

export type ManagedServer = {
    /** Undefined until main has answered. */
    state: ServerState | undefined;
    /** Whether the running server answers with its model, which it does only once downloaded and loaded. */
    ready: boolean;
};

/**
 * Runs the llama.cpp that the app installed while the active text connection is one the app manages, and stops it when
 * another connection becomes active so it does not hold on to the graphics memory. Main does the actual work, see
 * electron/servers/serverHandlers.ts. Components observe it through useManagedServer().
 */
export class ManagedServerStore {
    private readonly activeModel: ActiveModelStore;
    private readonly api: ServerApi;
    private readonly listeners = new Set<() => void>();
    private current: ManagedServer = {state: undefined, ready: false};
    /** The arguments last started with, so a server that exits on its own is not started again and again. */
    private startedKey: string | undefined;
    private readyTimer: ReturnType<typeof setInterval> | undefined;

    constructor(db: Database, activeModel: ActiveModelStore, api: ServerApi) {
        this.activeModel = activeModel;
        this.api = api;
        // llama.cpp is the only program so far.
        api.subscribe((_program, state) => this.receive(state));
        void api.state("llamacpp").then(state => this.receive(state));
        db.tableChanges.subscribe(["connection", "setting"], () => this.sync());
    }

    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    get snapshot(): ManagedServer {
        return this.current;
    }

    /** Starts the server for the active connection, also after it stopped by itself. */
    start(): void {
        const args = this.wantedArgs();
        if (args) {
            this.startWith(args);
        }
    }

    plan(): Promise<InstallPlan> {
        return this.api.plan("llamacpp");
    }

    install(): Promise<void> {
        return this.api.install("llamacpp");
    }

    /** The arguments for the active connection, or undefined when it is not one the app runs. */
    private wantedArgs(): string[] | undefined {
        const connection = this.activeModel.connection();
        if (connection?.managed !== "installed") {
            return undefined;
        }
        const tier = modelTiers.find(candidate => candidate.id === connection.modelTier);
        return tier && serveArgs(tier);
    }

    private startWith(args: string[]): void {
        this.startedKey = JSON.stringify(args);
        log.info("Starting llama.cpp");
        this.api
            .start("llamacpp", args)
            .catch((error: unknown) => log.error("Starting llama.cpp failed: {error}", {error: errorMessage(error)}));
    }

    private sync(): void {
        const {state} = this.current;
        if (!state) {
            return;
        }
        const args = this.wantedArgs();
        if (!args) {
            this.startedKey = undefined;
            if (state.runningArgs) {
                log.info("Stopping llama.cpp since its connection is no longer active");
                void this.api.stop("llamacpp");
            }
            return;
        }
        const key = JSON.stringify(args);
        if (
            !state.installed ||
            state.installing ||
            JSON.stringify(state.runningArgs) === key ||
            this.startedKey === key
        ) {
            return;
        }
        this.startWith(args);
    }

    private receive(state: ServerState): void {
        const wasReady = this.current.ready;
        this.current = {state, ready: !!state.runningArgs && wasReady};
        this.emit();
        if (wasReady && !this.current.ready) {
            this.activeModel.forget();
        }
        this.watchReady();
        this.sync();
    }

    private watchReady(): void {
        const starting = !!this.current.state?.runningArgs && !this.current.ready;
        if (!starting) {
            clearInterval(this.readyTimer);
            this.readyTimer = undefined;
            return;
        }
        this.readyTimer ??= setInterval(() => {
            llamacppServer.probe(managedBaseUrl).then(
                () => {
                    if (!this.current.state?.runningArgs || this.current.ready) {
                        return;
                    }
                    log.info("llama.cpp is ready");
                    this.current = {...this.current, ready: true};
                    this.emit();
                    this.watchReady();
                    // The model was resolved against a server that was not up yet.
                    this.activeModel.forget();
                },
                () => undefined
            );
        }, readyPollIntervalMs);
    }

    private emit(): void {
        for (const listener of this.listeners) {
            listener();
        }
    }
}
