import type {Api, Context, Model, Provider} from "@earendil-works/pi-ai";
import type {Selectable} from "kysely";

import type {Connection} from "../db/schema.ts";

/** A connection turned into what pi-ai needs for a request. */
export type ResolvedModel = {
    provider: Provider;
    model: Model<Api>;
    /** Runs right before streaming with the context about to be sent, so the dummy can script its reply to it. */
    prepare?: (context: Context) => void;
};

export type ResolveModel = (connection: Selectable<Connection>, signal: AbortSignal) => Promise<ResolvedModel>;

/** What a connection test found out about the model, for saving with the connection. */
export type LoadedModel = {modelId: string; contextWindow: number | undefined};
