import type {Api, Context, Model, Provider} from "@earendil-works/pi-ai";
import type {Selectable} from "kysely";

import type {Connection} from "../db/schema.ts";

/**
 * What a server takes beyond pi-ai's Context, put into the request by the payload hook, see payloadHook.ts. Both
 * depend on the model's chat template being rendered server side, so only the local servers claim them.
 */
export type PayloadFeatures = {
    /** A system message inside the history, where the reminder then goes instead of under the newest user message. */
    systemInHistory: boolean;
    /** A partial thinking block at the end of the request, which the model continues. */
    thinkingPrefill: boolean;
};

export const noPayloadFeatures: PayloadFeatures = {systemInHistory: false, thinkingPrefill: false};

/** A connection turned into what pi-ai needs for a request. */
export type ResolvedModel = {
    provider: Provider;
    model: Model<Api>;
    /** Absent for a server that takes nothing beyond the Context. */
    features?: PayloadFeatures;
    /** Runs right before streaming with the context about to be sent, so the dummy can script its reply to it. */
    prepare?: (context: Context) => void;
};

export type ResolveModel = (connection: Selectable<Connection>, signal: AbortSignal) => Promise<ResolvedModel>;

/** What a connection test found out about the model, for saving with the connection. */
export type LoadedModel = {modelId: string; contextWindow: number | undefined};
