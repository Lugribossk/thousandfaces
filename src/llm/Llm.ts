import {type AssistantMessage, type Context, createModels, type Message as LlmMessage} from "@earendil-works/pi-ai";
import type {Selectable} from "kysely";

import {defaultUserName, type MacroNames, resolveMacros} from "../data/macros.ts";
import {MessageTree} from "../data/messageTree.ts";
import {dbNow, parseDbTimestamp} from "../data/timestamps.ts";
import type {Database} from "../db/Database.ts";
import type {Connection, Conversation, DB, Message} from "../db/schema.ts";
import {getLogger} from "../logging.ts";

import {type ResolvedModel, type ResolveModel, resolveModel as resolveConfiguredModel} from "./connections.ts";

const log = getLogger("llm");

/** Every write re-renders the conversation, so streamed deltas are batched up rather than written one by one. */
const flushIntervalMs = 100;

export type Generation = {conversationId: string; messageId: string};

export type ActiveModel =
    | {connection: Selectable<Connection>; modelId: string; contextWindow: number; error?: undefined}
    | {connection: Selectable<Connection> | undefined; modelId?: undefined; contextWindow?: undefined; error: string};

/** How many tokens a reply and the prompt leading up to it took, when the provider reports it. */
type Usage = {promptTokens: number; completionTokens: number};

type LlmDb = Database<Pick<DB, "character" | "connection" | "conversation" | "message" | "setting">>;

/**
 * The app's single entry point to the language model: generates assistant replies with the active connection, streaming
 * them into the message table. Only one reply is generated at a time. Components observe the state through useLlm() and
 * the message rows through useDb().
 */
export class Llm {
    private readonly db: LlmDb;
    private readonly resolveModel: ResolveModel;
    private readonly models = createModels();
    private readonly listeners = new Set<() => void>();
    private current: {generation: Generation; abort: AbortController} | undefined;
    private flushTimer: ReturnType<typeof setTimeout> | undefined;
    private activeModelCache: {key: string; promise: Promise<ActiveModel>} | undefined;

    constructor(db: LlmDb, resolveModel: ResolveModel = resolveConfiguredModel) {
        this.db = db;
        this.resolveModel = resolveModel;
    }

    /** The reply being generated right now, if any. Same object until it changes, so it works as a store snapshot. */
    get generation(): Generation | undefined {
        return this.current?.generation;
    }

    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    /** Fails replies that were still streaming when the app last exited, so they stop looking pending. */
    recoverInterrupted(): void {
        const result = this.db.run(
            this.db.query
                .updateTable("message")
                .set({error: "Interrupted by the app closing.", completedAt: dbNow})
                .where("completedAt", "is", null)
        );
        if (result.numUpdatedRows > 0) {
            log.info("Marked {count} interrupted replies as failed.", {count: result.numUpdatedRows});
        }
    }

    /** Generates a reply to the given message with the active connection. Rejects while another reply is being generated. */
    async reply(parentMessageId: string): Promise<void> {
        if (this.current) {
            throw new Error("A reply is already being generated.");
        }

        const connection = this.activeConnection();
        const parent = this.db.findUnique(
            this.db.query.selectFrom("message").selectAll().where("id", "=", parentMessageId)
        );
        const conversationId = parent.conversationId;
        const conversation = this.db.findUnique(
            this.db.query.selectFrom("conversation").selectAll().where("id", "=", conversationId)
        );

        // Inserted first so the conversation shows the pending reply, also when it fails right away.
        const messageId = this.insertReply(conversationId, parent.id, connection?.id ?? null);
        const abort = new AbortController();
        this.current = {generation: {conversationId, messageId}, abort};
        this.notify();

        try {
            if (!connection) {
                throw new Error("No active connection. Pick one in the settings.");
            }
            const context = this.buildContext(conversation, parent);
            const resolved = await this.resolveModel(connection, abort.signal);
            this.models.setProvider(resolved.provider);
            resolved.prepare?.(context);
            await this.stream(messageId, resolved, context, connection, conversation, abort.signal);
        } catch (error) {
            const message = abort.signal.aborted ? "Stopped." : errorMessage(error);
            log.warn("Generating a reply failed: {message}", {message, error});
            this.finish(messageId, {error: message});
        } finally {
            this.current = undefined;
            this.notify();
        }
    }

    /** Stops the current generation, keeping what was produced so far. */
    stop(): void {
        this.current?.abort.abort();
    }

    /**
     * The model the active connection would use right now. Never rejects, failures come back as the error variant. The
     * same promise is returned as long as the connection is unchanged, so components can read it with React's use().
     */
    activeModel(): Promise<ActiveModel> {
        const connection = this.activeConnection();
        const key = JSON.stringify(connection ?? null);
        if (this.activeModelCache?.key !== key) {
            const promise = connection
                ? this.resolveModel(connection, new AbortController().signal).then(
                      (resolved): ActiveModel => ({
                          connection,
                          modelId: resolved.model.id,
                          contextWindow: resolved.model.contextWindow
                      }),
                      (error: unknown): ActiveModel => ({connection, error: errorMessage(error)})
                  )
                : Promise.resolve<ActiveModel>({connection, error: "No active connection. Pick one in the settings."});
            this.activeModelCache = {key, promise};
        }
        return this.activeModelCache.promise;
    }

    /** Drops the cached active model so the next activeModel() call asks the connection again. */
    forgetActiveModel(): void {
        this.activeModelCache = undefined;
    }

    /** Adds the empty reply as a new branch below the parent and makes it the conversation's active leaf. */
    private insertReply(conversationId: string, parentId: string, connectionId: string | null): string {
        using tx = this.db.transaction();
        const {id} = this.db.run(
            this.db.query
                .insertInto("message")
                .values({conversationId, role: "assistant", parentId, connectionId})
                .returning("id")
        );
        this.db.run(this.db.query.updateTable("conversation").set({activeLeafId: id}).where("id", "=", conversationId));
        tx.commit();
        return id;
    }

    private activeConnection(): Selectable<Connection> | undefined {
        const {activeConnectionId} = this.db.findUnique(this.db.query.selectFrom("setting").selectAll());
        if (activeConnectionId === null) {
            return undefined;
        }
        return this.db.findOne(this.db.query.selectFrom("connection").selectAll().where("id", "=", activeConnectionId));
    }

    private async stream(
        messageId: string,
        {model}: ResolvedModel,
        context: Context,
        connection: Selectable<Connection>,
        conversation: Selectable<Conversation>,
        signal: AbortSignal
    ): Promise<void> {
        let content = "";
        let thinking = "";
        let responseModel = model.id;
        const scheduleFlush = () => {
            this.flushTimer ??= setTimeout(() => {
                this.flushTimer = undefined;
                this.db.run(
                    this.db.query
                        .updateTable("message")
                        .set({content: content || null, thinking: thinking || null})
                        .where("id", "=", messageId)
                );
            }, flushIntervalMs);
        };

        const events = this.models.streamSimple(model, context, {
            signal,
            apiKey: connection.apiKey ?? undefined,
            // Only on/off is configurable, the level is left at the provider's middle setting.
            reasoning: connection.thinking === 1 ? "medium" : undefined,
            temperature: conversation.temperature ?? undefined,
            samplingParams: parseSamplingParams(conversation.samplingParams)
        });
        for await (const event of events) {
            switch (event.type) {
                case "text_delta":
                    content += event.delta;
                    scheduleFlush();
                    break;
                case "thinking_delta":
                    thinking += event.delta;
                    scheduleFlush();
                    break;
                case "done":
                    responseModel = event.message.responseModel ?? event.message.model;
                    this.finish(messageId, {content, thinking, model: responseModel, usage: toUsage(event.message)});
                    break;
                case "error": {
                    responseModel = event.error.responseModel ?? event.error.model;
                    const error =
                        event.error.stopReason === "aborted"
                            ? "Stopped."
                            : (event.error.errorMessage ?? "Unknown error.");
                    this.finish(messageId, {
                        content,
                        thinking,
                        model: responseModel,
                        usage: toUsage(event.error),
                        error
                    });
                    break;
                }
                default:
                    break;
            }
        }
    }

    /** Writes the final state of the reply. Empty text is stored as null so the UI can tell nothing was produced. */
    private finish(
        messageId: string,
        {
            content = "",
            thinking = "",
            model,
            usage,
            error
        }: {content?: string; thinking?: string; model?: string; usage?: Usage; error?: string}
    ): void {
        clearTimeout(this.flushTimer);
        this.flushTimer = undefined;
        this.db.run(
            this.db.query
                .updateTable("message")
                .set({
                    content: content || null,
                    thinking: thinking || null,
                    model: model ?? null,
                    promptTokens: usage?.promptTokens ?? null,
                    completionTokens: usage?.completionTokens ?? null,
                    error: error ?? null,
                    completedAt: dbNow
                })
                .where("id", "=", messageId)
        );
    }

    /**
     * The conversation prompt plus the given message and those leading up to it, following the parent chain back, with
     * the name macros filled in.
     */
    private buildContext(conversation: Selectable<Conversation>, parent: Selectable<Message>): Context {
        const {name} = this.db.findUnique(
            this.db.query.selectFrom("character").select("name").where("id", "=", conversation.characterId)
        );
        const names: MacroNames = {char: name, user: defaultUserName};
        const tree = new MessageTree(
            this.db.findAll(
                this.db.query.selectFrom("message").selectAll().where("conversationId", "=", conversation.id)
            )
        );
        const chain = tree.activePath(parent.id).map(entry => entry.message);

        const messages = chain.flatMap((message): LlmMessage[] => {
            // Failed replies that produced nothing have no content to send along.
            if (message.content === null) {
                return [];
            }
            const content = resolveMacros(message.content, names);
            const timestamp = parseDbTimestamp(message.createdAt).getTime();
            if (message.role === "user") {
                return [{role: "user", content, timestamp}];
            }
            return [
                {
                    role: "assistant",
                    content: [{type: "text", text: content}],
                    api: "",
                    provider: "",
                    model: message.model ?? "",
                    usage: {
                        input: 0,
                        output: 0,
                        cacheRead: 0,
                        cacheWrite: 0,
                        totalTokens: 0,
                        cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0}
                    },
                    stopReason: "stop",
                    timestamp
                }
            ];
        });

        return {
            systemPrompt: conversation.prompt === "" ? undefined : resolveMacros(conversation.prompt, names),
            messages
        };
    }

    private notify(): void {
        for (const listener of this.listeners) {
            listener();
        }
    }
}

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * The prompt size is what the model actually had in its context, so cached tokens are added back in. All zeros means the
 * provider did not report usage, e.g. when the request failed before it answered.
 */
const toUsage = ({usage}: AssistantMessage): Usage | undefined => {
    if (usage.totalTokens === 0) {
        return undefined;
    }
    return {promptTokens: usage.input + usage.cacheRead + usage.cacheWrite, completionTokens: usage.output};
};

const parseSamplingParams = (json: string | null): Record<string, unknown> | undefined => {
    if (json === null || json.trim() === "") {
        return undefined;
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(json);
    } catch {
        throw new Error("The conversation's sampling parameters are not valid JSON.");
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("The conversation's sampling parameters must be a JSON object.");
    }
    return parsed as Record<string, unknown>;
};
