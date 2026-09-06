import {
    type AssistantMessage,
    type Context,
    createModels,
    type Message as LlmMessage,
    type ToolCall,
    type UserMessage
} from "@earendil-works/pi-ai";
import type {Selectable} from "kysely";

import {toBase64} from "../data/bytes.ts";
import {errorMessage} from "../data/errors.ts";
import {defaultUserName, type MacroNames, resolveMacros} from "../data/macros.ts";
import {MessageTree} from "../data/messageTree.ts";
import {dbNow, parseDbTimestamp} from "../data/timestamps.ts";
import type {Database} from "../db/Database.ts";
import type {Connection, Conversation, Message} from "../db/schema.ts";
import {getLogger} from "../logging.ts";

import {imagesPrompt, showImageTool, showImageToolName} from "./characterImages.ts";
import {type ResolvedModel, type ResolveModel, resolveModel as resolveConfiguredModel} from "./connections.ts";
import {activeMemories, memoriesPrompt, rememberTool} from "./memories.ts";

const log = getLogger("llm");

/** Every write re-renders the conversation, so streamed deltas are batched up rather than written one by one. */
const flushIntervalMs = 100;

/**
 * How many times the model gets to continue after a reply that only called tools and wrote no prose. Gemma 4 12b often
 * answers a tool result with one more tool call before writing, so one is too few; the cap stops it from looping.
 */
const maxToolContinuations = 2;

/** How many of the newest attached images are sent as pixels; the rest are only mentioned. */
const maxImagesSent = 3;

/** The attachments among the messages that go to the model as pixels: the newest few, since each costs tokens every turn. */
export const sentAttachmentImageIds = (messages: Pick<Selectable<Message>, "attachmentImageId">[]): string[] =>
    messages
        .flatMap(message => (message.attachmentImageId === null ? [] : [message.attachmentImageId]))
        .slice(-maxImagesSent);

export type Generation = {conversationId: string; messageId: string};

export type ActiveModel =
    | {
          connection: Selectable<Connection>;
          modelId: string;
          contextWindow: number;
          /** Whether images attached to messages reach the model. */
          acceptsImages: boolean;
          error?: undefined;
      }
    | {
          connection: Selectable<Connection> | undefined;
          modelId?: undefined;
          contextWindow?: undefined;
          acceptsImages?: undefined;
          error: string;
      };

/** How many tokens a reply and the prompt leading up to it took, when the provider reports it. */
type Usage = {promptTokens: number; completionTokens: number};

/**
 * The app's single entry point to the language model: generates assistant replies with the active connection, streaming
 * them into the message table. Only one reply is generated at a time. Components observe the state through useLlm() and
 * the message rows through useDb().
 */
export class Llm {
    private readonly db: Database;
    private readonly resolveModel: ResolveModel;
    private readonly models = createModels();
    private readonly listeners = new Set<() => void>();
    private current: {generation: Generation; abort: AbortController} | undefined;
    private flushTimer: ReturnType<typeof setTimeout> | undefined;
    private activeModelCache: {key: string; promise: Promise<ActiveModel>} | undefined;

    constructor(db: Database, resolveModel: ResolveModel = resolveConfiguredModel) {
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
            const resolved = await this.resolveModel(connection, abort.signal);
            this.models.setProvider(resolved.provider);
            const context = this.buildContext(conversation, parent, resolved.model.input.includes("image"));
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
     * A one-off answer from the active connection for utilities like naming a conversation, returned as text and stored
     * nowhere. Runs alongside a reply being generated, without tools or thinking. Rejects when it fails.
     */
    async complete({
        systemPrompt,
        prompt,
        temperature,
        maxTokens,
        onPartial,
        signal = new AbortController().signal
    }: {
        systemPrompt?: string;
        prompt: string;
        /** Left to the provider's default when not given. */
        temperature?: number;
        /** A ceiling on the answer, for answers that must be complete to be usable, like JSON. */
        maxTokens?: number;
        /** Gets the answer so far while it streams in, at most every flush interval, for showing progress. */
        onPartial?: (text: string) => void;
        signal?: AbortSignal;
    }): Promise<string> {
        const connection = this.activeConnection();
        if (!connection) {
            throw new Error("No active connection. Pick one in the settings.");
        }
        const resolved = await this.resolveModel(connection, signal);
        this.models.setProvider(resolved.provider);
        const context: Context = {systemPrompt, messages: [{role: "user", content: prompt, timestamp: Date.now()}]};
        resolved.prepare?.(context);
        const events = this.models.streamSimple(resolved.model, context, {
            signal,
            apiKey: connection.apiKey ?? undefined,
            temperature,
            maxTokens
        });

        let text = "";
        let partialTimer: ReturnType<typeof setTimeout> | undefined;
        for await (const event of events) {
            if (event.type === "text_delta" && onPartial) {
                text += event.delta;
                partialTimer ??= setTimeout(() => {
                    partialTimer = undefined;
                    onPartial(text);
                }, flushIntervalMs);
            }
        }
        clearTimeout(partialTimer);
        const message = await events.result();
        if (message.stopReason === "error" || message.stopReason === "aborted") {
            throw new Error(message.stopReason === "aborted" ? "Stopped." : (message.errorMessage ?? "Unknown error."));
        }
        return message.content
            .map(block => (block.type === "text" ? block.text : ""))
            .join("")
            .trim();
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
                          contextWindow: resolved.model.contextWindow,
                          acceptsImages: resolved.model.input.includes("image")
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
        let continuations = 0;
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

        const options = {
            signal,
            apiKey: connection.apiKey ?? undefined,
            // Only on/off is configurable, the level is left at the provider's middle setting.
            reasoning: connection.thinking === 1 ? ("medium" as const) : undefined,
            temperature: conversation.temperature ?? undefined,
            samplingParams: parseSamplingParams(conversation.samplingParams)
        };
        // Loops only when the model ends a turn with tool calls and no prose, to give it a go at the prose.
        for (let events = this.models.streamSimple(model, context, options); ;) {
            let next: typeof events | undefined;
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
                    case "done": {
                        responseModel = event.message.responseModel ?? event.message.model;
                        const results = this.runTools(messageId, conversation.characterId, event.message);
                        if (results.length > 0 && content === "" && continuations < maxToolContinuations) {
                            continuations++;
                            context.messages.push(event.message, ...results);
                            next = this.models.streamSimple(model, context, options);
                            break;
                        }
                        this.finish(messageId, {
                            content,
                            thinking,
                            model: responseModel,
                            usage: toUsage(event.message)
                        });
                        break;
                    }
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
            if (!next) {
                return;
            }
            events = next;
        }
    }

    /**
     * Carries out the tool calls in a finished reply and returns their results, in the shape the model expects when the
     * conversation continues. Unknown tools get an error result rather than failing the reply.
     */
    private runTools(messageId: string, characterId: string, message: AssistantMessage): LlmMessage[] {
        return message.content
            .filter((block): block is ToolCall => block.type === "toolCall")
            .map(call => {
                const result = this.runTool(messageId, characterId, call);
                return {
                    role: "toolResult",
                    toolCallId: call.id,
                    toolName: call.name,
                    content: [{type: "text", text: result.text}],
                    isError: result.isError,
                    timestamp: Date.now()
                };
            });
    }

    private runTool(messageId: string, characterId: string, call: ToolCall): {text: string; isError: boolean} {
        if (call.name === showImageToolName) {
            return this.showImage(messageId, characterId, call.arguments.keyword);
        }
        if (call.name !== rememberTool.name) {
            log.warn("The model called the unknown tool {name}.", {name: call.name});
            return {text: `Unknown tool "${call.name}".`, isError: true};
        }
        const content = call.arguments.content;
        if (typeof content !== "string" || content.trim() === "") {
            return {text: "Nothing to remember: content must be a non-empty string.", isError: true};
        }
        this.db.run(
            this.db.query
                .insertInto("memory")
                .values({characterId, sourceMessageId: messageId, content: content.trim()})
        );
        log.info("Remembered: {content}", {content});
        return {text: "Remembered.", isError: false};
    }

    /** Attaches the character image with the keyword to the reply. A later call in the same reply replaces the earlier. */
    private showImage(messageId: string, characterId: string, keyword: unknown): {text: string; isError: boolean} {
        const image =
            typeof keyword === "string"
                ? this.db.findOne(
                      this.db.query
                          .selectFrom("characterImage")
                          .select("imageId")
                          .where("characterId", "=", characterId)
                          .where("keyword", "=", keyword)
                  )
                : undefined;
        if (!image) {
            return {text: `There is no image with the keyword ${JSON.stringify(keyword)}.`, isError: true};
        }
        this.db.run(
            this.db.query.updateTable("message").set({shownImageId: image.imageId}).where("id", "=", messageId)
        );
        log.info("Showing the image {keyword}", {keyword});
        return {text: "The image is shown with your reply.", isError: false};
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
     * The conversation prompt with the applicable memories appended, plus the given message and those leading up to it,
     * following the parent chain back, with the name macros filled in.
     */
    private buildContext(
        conversation: Selectable<Conversation>,
        parent: Selectable<Message>,
        /** Whether the model takes images, which decides if attachments are sent or only mentioned. */
        canSeeImages: boolean
    ): Context {
        const {name} = this.db.findUnique(
            this.db.query.selectFrom("character").select("name").where("id", "=", conversation.characterId)
        );
        const names: MacroNames = {char: name, user: defaultUserName};
        const memories = activeMemories(this.db, conversation.characterId, conversation.id, parent.id);
        const imageKeywords = this.db
            .findAll(
                this.db.query
                    .selectFrom("characterImage")
                    .select("keyword")
                    .where("characterId", "=", conversation.characterId)
                    .orderBy("createdAt")
            )
            .map(image => image.keyword.trim());
        const tree = new MessageTree(
            this.db.findAll(
                this.db.query.selectFrom("message").selectAll().where("conversationId", "=", conversation.id)
            )
        );
        const chain = tree.activePath(parent.id).map(entry => entry.message);
        const sentImages = new Set(canSeeImages ? sentAttachmentImageIds(chain) : []);

        const messages = chain.flatMap((message): LlmMessage[] => {
            // Failed replies that produced nothing have no content to send along.
            if (message.content === null) {
                return [];
            }
            const content = resolveMacros(message.content, names);
            const timestamp = parseDbTimestamp(message.createdAt).getTime();
            if (message.role === "user") {
                return [
                    {
                        role: "user",
                        content: this.userContent(content, message.attachmentImageId, sentImages),
                        timestamp
                    }
                ];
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

        const systemPrompt = [
            conversation.prompt,
            memoriesPrompt(memories.map(memory => memory.content)),
            imagesPrompt(imageKeywords)
        ]
            .filter(part => part)
            .join("\n\n");
        return {
            systemPrompt: systemPrompt === "" ? undefined : resolveMacros(systemPrompt, names),
            messages,
            tools: imageKeywords.length > 0 ? [rememberTool, showImageTool(imageKeywords)] : [rememberTool]
        };
    }

    /** The user's text with the attached image alongside when it is among those sent, or a note about it when not. */
    private userContent(
        text: string,
        attachmentImageId: string | null,
        sentImages: Set<string>
    ): UserMessage["content"] {
        if (attachmentImageId === null) {
            return text;
        }
        if (!sentImages.has(attachmentImageId)) {
            return `${text}\n\n[The user attached an image here, which is not shown to you.]`;
        }
        // The row is there as long as the id is: deleting an image nulls the reference.
        const image = this.db.findUnique(
            this.db.query.selectFrom("image").select(["mimeType", "data"]).where("id", "=", attachmentImageId)
        );
        return [
            {type: "text", text},
            {type: "image", data: toBase64(image.data), mimeType: image.mimeType}
        ];
    }

    private notify(): void {
        for (const listener of this.listeners) {
            listener();
        }
    }
}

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
