import {
    type AssistantMessage,
    type Context,
    createModels,
    type Message as LlmMessage,
    type ToolCall
} from "@earendil-works/pi-ai";
import type {Selectable} from "kysely";

import {getLogger} from "../app/logging.ts";
import {toBase64} from "../data/bytes.ts";
import {errorMessage} from "../data/errors.ts";
import {MessageTree} from "../data/messageTree.ts";
import {dbNow} from "../data/timestamps.ts";
import type {Database} from "../db/Database.ts";
import type {Connection, Conversation} from "../db/schema.ts";

import {assembleContext, type AssembledContext} from "./assembleContext.ts";
import {showImageToolName} from "./characterImages.ts";
import {
    hostedModels,
    type LoadedModel,
    type ResolvedModel,
    type ResolveModel,
    resolveModel as resolveConfiguredModel
} from "./connections.ts";
import {continueInstruction, joinContinuation} from "./continuation.ts";
import {describeContext} from "./describeContext.ts";
import {characterLore} from "./lore.ts";
import {activeMemories, rememberTool} from "./memories.ts";
import {matchModelProfile} from "./modelProfiles.ts";
import {personaName} from "./personas.ts";
import {rewriteInstruction} from "./rewrite.ts";

const log = getLogger("llm");
/** The complete prompts as they go out, at trace level so nothing shows them by default, see logging.ts. */
const promptLog = getLogger("llm", "prompt");

/** Every write re-renders the conversation, so streamed deltas are batched up rather than written one by one. */
const flushIntervalMs = 100;

/**
 * How many times the model gets to continue after a reply that only called tools and wrote no prose. Gemma 4 12b often
 * answers a tool result with one more tool call before writing, so one is too few; the cap stops it from looping.
 */
const maxToolContinuations = 2;

export type Generation = {conversationId: string; messageId: string};

/** What an assistant message is generated from. */
type GenerationRequest = {
    /** The message the new one hangs below, null for a greeting. */
    parentId: string | null;
    /** The last message of the chain sent to the model: the parent for a reply, the reply itself for a rewrite or continuation. */
    leafId: string;
    /** Set when rewriting the draft at the leaf, empty for a substantially different take. */
    rewriteDirection?: string;
    /** Set when continuing the reply at the leaf, which is then appended to instead of a new row being inserted. */
    continuing?: boolean;
    /** Whether a new reply becomes the conversation's active leaf. Defaults to yes. */
    activate?: boolean;
};

/** What a message already holds when a generation appends to it, empty for a fresh reply. */
type ExistingText = {content: string; thinking: string};

const noText: ExistingText = {content: "", thinking: ""};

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
          error?: undefined;
      }
    | {
          connection: Selectable<Connection> | undefined;
          modelId?: undefined;
          modelNames?: undefined;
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
    /** Both keyed on the connection row, so a changed connection resolves again. */
    private resolvedCache: {key: string; promise: Promise<ResolvedModel>} | undefined;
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

    /**
     * Generates a reply to the given message with the active connection. The reply becomes the active leaf unless told
     * otherwise, which keeps the current branch on screen while another take is generated beside it. Rejects while another
     * reply is being generated.
     */
    async reply(parentMessageId: string, {activate = true}: {activate?: boolean} = {}): Promise<void> {
        const parent = this.db.findUnique(
            this.db.query.selectFrom("message").selectAll().where("id", "=", parentMessageId)
        );
        await this.generate(parent.conversationId, {parentId: parent.id, leafId: parent.id, activate});
    }

    /**
     * Rewrites an existing reply into a new sibling of it, from a user-supplied direction. An empty direction asks for
     * a substantially different take. Streams like a reply, without tools, into the sibling row; the draft stays as a
     * swipeable alternative. Rejects while another reply is being generated.
     */
    async rewrite(targetMessageId: string, direction: string): Promise<void> {
        const target = this.db.findUnique(
            this.db.query.selectFrom("message").selectAll().where("id", "=", targetMessageId)
        );
        await this.generate(target.conversationId, {
            parentId: target.parentId,
            leafId: target.id,
            rewriteDirection: direction
        });
    }

    /**
     * Continues an existing reply in place: the model gets the reply as it stands and writes on from there, and the
     * continuation is appended to the row as it streams. Without tools, like a rewrite. Rejects while another reply is
     * being generated.
     */
    async continue(targetMessageId: string): Promise<void> {
        const target = this.db.findUnique(
            this.db.query.selectFrom("message").selectAll().where("id", "=", targetMessageId)
        );
        await this.generate(target.conversationId, {parentId: target.parentId, leafId: target.id, continuing: true});
    }

    /**
     * Streams an assistant message: a new one below the parent, or more of the one being continued. The row is inserted
     * or reopened before anything can fail, so the conversation shows the pending reply and a failure ends up as its
     * error rather than a rejection.
     */
    private async generate(conversationId: string, request: GenerationRequest): Promise<void> {
        if (this.current) {
            throw new Error("A reply is already being generated.");
        }

        const connection = this.activeConnection();
        const conversation = this.db.findUnique(
            this.db.query.selectFrom("conversation").selectAll().where("id", "=", conversationId)
        );
        let messageId: string;
        let existing = noText;
        if (request.continuing) {
            messageId = request.leafId;
            existing = this.reopenReply(messageId, connection?.id ?? null);
        } else {
            messageId = this.insertReply(
                conversationId,
                request.parentId,
                connection?.id ?? null,
                request.activate ?? true
            );
        }
        const abort = new AbortController();
        this.current = {generation: {conversationId, messageId}, abort};
        this.notify();

        try {
            if (!connection) {
                throw new Error("No active connection. Pick one in the settings.");
            }
            const resolved = await this.resolveActive(connection, abort.signal);
            this.models.setProvider(resolved.provider);
            const context = this.buildContext(conversation, request, resolved.model.input.includes("image"));
            resolved.prepare?.(context);
            log.debug(
                "Generating reply {messageId} in conversation {conversationId} with {model} from {messages} messages, rewrite: {rewrite}, continue: {continue}",
                {
                    messageId,
                    conversationId,
                    model: resolved.model.id,
                    messages: context.messages.length,
                    rewrite: request.rewriteDirection !== undefined,
                    continue: request.continuing === true
                }
            );
            await this.stream(messageId, existing, resolved, context, connection, conversation, abort.signal);
        } catch (error) {
            const message = abort.signal.aborted ? "Stopped." : errorMessage(error);
            log.warn("Generating reply {messageId} failed: {message}", {messageId, message, error});
            this.resolvedCache = undefined;
            this.finish(messageId, {...existing, error: message});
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
        const resolved = await this.resolveActive(connection, signal);
        this.models.setProvider(resolved.provider);
        const context: Context = {systemPrompt, messages: [{role: "user", content: prompt, timestamp: Date.now()}]};
        resolved.prepare?.(context);
        const startedAt = Date.now();
        promptLog.trace("Completion with {model}:\n{prompt}", {
            model: resolved.model.id,
            prompt: describeContext(context)
        });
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
        log.info("Completion with {model} finished in {seconds}s, {usage}", {
            model: message.responseModel ?? message.model,
            seconds: elapsedSeconds(startedAt),
            usage: describeUsage(message)
        });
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
                ? this.resolveActive(connection, new AbortController().signal).then(
                      (resolved): ActiveModel => ({
                          connection,
                          modelId: resolved.model.id,
                          modelNames: [...new Set([resolved.model.id, resolved.model.name])],
                          contextWindow: resolved.model.contextWindow || undefined,
                          acceptsImages: resolved.model.input.includes("image")
                      }),
                      (error: unknown): ActiveModel => ({connection, error: errorMessage(error)})
                  )
                : Promise.resolve<ActiveModel>({connection, error: "No active connection. Pick one in the settings."});
            this.activeModelCache = {key, promise};
        }
        return this.activeModelCache.promise;
    }

    /**
     * Checks a connection before it is saved: resolves its model, which for llama.cpp means reaching the server, and asks
     * hosted providers for a few tokens since a bad key or model only shows up on an actual request. Costs a fraction of a
     * cent there. Rejects with the reason.
     */
    async testConnection(connection: Selectable<Connection>, signal: AbortSignal): Promise<LoadedModel> {
        const resolved = await this.resolveModel(connection, signal);
        if (hostedModels(connection.provider)) {
            this.models.setProvider(resolved.provider);
            const context: Context = {
                messages: [{role: "user", content: "Reply with the word OK.", timestamp: Date.now()}]
            };
            const events = this.models.streamSimple(resolved.model, context, {
                signal,
                apiKey: connection.apiKey ?? undefined,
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

    /** Drops the cached model so the next call asks the connection again. */
    forgetActiveModel(): void {
        this.resolvedCache = undefined;
        this.activeModelCache = undefined;
    }

    /**
     * The immersion prompt of the profile matching the active model, empty when there is no connection, no profile or
     * none matched. The character and scenario creators append it so their content does not get hedged away.
     */
    async immersionPrompt(): Promise<string> {
        const active = await this.activeModel();
        if (!active.modelNames) {
            return "";
        }
        const profiles = this.db.findAll(this.db.query.selectFrom("modelProfile").selectAll());
        return matchModelProfile(profiles, active.modelNames)?.immersionPrompt ?? "";
    }

    /**
     * The connection's provider and model, resolved once and reused by replies, completions and activeModel(), since
     * llama.cpp is asked over the network which model it serves. A failed resolution is not kept, and a failed generation
     * drops it too in case the server has switched models since.
     */
    private resolveActive(connection: Selectable<Connection>, signal: AbortSignal): Promise<ResolvedModel> {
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

    /** Adds the empty reply as a new branch below the parent, and makes it the conversation's active leaf when asked. */
    private insertReply(
        conversationId: string,
        parentId: string | null,
        connectionId: string | null,
        activate: boolean
    ): string {
        using tx = this.db.transaction();
        const {id} = this.db.run(
            this.db.query
                .insertInto("message")
                .values({conversationId, role: "assistant", parentId, connectionId})
                .returning("id")
        );
        if (activate) {
            this.db.run(
                this.db.query.updateTable("conversation").set({activeLeafId: id}).where("id", "=", conversationId)
            );
        }
        tx.commit();
        return id;
    }

    /**
     * Puts a finished reply back into the pending state for a continuation and returns what it holds so far. A previous
     * error is cleared, since the continuation is a fresh attempt at the same message.
     */
    private reopenReply(messageId: string, connectionId: string | null): ExistingText {
        const message = this.db.findUnique(
            this.db.query.selectFrom("message").select(["content", "thinking"]).where("id", "=", messageId)
        );
        this.db.run(
            this.db.query
                .updateTable("message")
                .set({error: null, completedAt: null, connectionId})
                .where("id", "=", messageId)
        );
        return {content: message.content ?? "", thinking: message.thinking ?? ""};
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
        /** What the message held before, which the streamed text is appended to. Empty for a fresh reply. */
        existing: ExistingText,
        {model}: ResolvedModel,
        context: Context,
        connection: Selectable<Connection>,
        conversation: Selectable<Conversation>,
        signal: AbortSignal
    ): Promise<void> {
        let streamed = "";
        let streamedThinking = "";
        let responseModel = model.id;
        let toolContinuations = 0;
        const startedAt = Date.now();
        // The reply as it should be stored: the existing text with the streamed text joined on.
        const text = (): ExistingText => ({
            content: joinContinuation(existing.content, streamed),
            thinking: [existing.thinking, streamedThinking].filter(part => part !== "").join("\n\n")
        });
        const scheduleFlush = () => {
            this.flushTimer ??= setTimeout(() => {
                this.flushTimer = undefined;
                const {content, thinking} = text();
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
        const request = () => {
            promptLog.trace("Reply {messageId} with {model} {options}:\n{prompt}", {
                messageId,
                model: model.id,
                options: {
                    reasoning: options.reasoning,
                    temperature: options.temperature,
                    samplingParams: options.samplingParams
                },
                prompt: describeContext(context)
            });
            return this.models.streamSimple(model, context, options);
        };
        // Loops only when the model ends a turn with tool calls and no prose, to give it a go at the prose.
        for (let events = request(); ;) {
            let next: typeof events | undefined;
            for await (const event of events) {
                switch (event.type) {
                    case "text_delta":
                        streamed += event.delta;
                        scheduleFlush();
                        break;
                    case "thinking_delta":
                        streamedThinking += event.delta;
                        scheduleFlush();
                        break;
                    case "done": {
                        responseModel = event.message.responseModel ?? event.message.model;
                        const results = this.runTools(messageId, conversation.characterId, event.message);
                        if (results.length > 0 && streamed === "" && toolContinuations < maxToolContinuations) {
                            toolContinuations++;
                            log.debug("Reply {messageId} only called tools, continuing ({continuations})", {
                                messageId,
                                continuations: toolContinuations
                            });
                            context.messages.push(event.message, ...results);
                            next = request();
                            break;
                        }
                        log.info(
                            "Reply {messageId} with {model} finished in {seconds}s, {usage}, {characters} characters of text, {stopReason}",
                            {
                                messageId,
                                model: responseModel,
                                seconds: elapsedSeconds(startedAt),
                                usage: describeUsage(event.message),
                                characters: streamed.length,
                                stopReason: event.message.stopReason
                            }
                        );
                        this.finish(messageId, {...text(), model: responseModel, usage: toUsage(event.message)});
                        break;
                    }
                    case "error": {
                        responseModel = event.error.responseModel ?? event.error.model;
                        const error =
                            event.error.stopReason === "aborted"
                                ? "Stopped."
                                : (event.error.errorMessage ?? "Unknown error.");
                        log.warn("Reply {messageId} with {model} failed after {seconds}s: {error}", {
                            messageId,
                            model: responseModel,
                            seconds: elapsedSeconds(startedAt),
                            error
                        });
                        this.resolvedCache = undefined;
                        this.finish(messageId, {...text(), model: responseModel, usage: toUsage(event.error), error});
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
        log.debug("The model called {name} with {arguments}", {name: call.name, arguments: call.arguments});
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
        log.debug("Remembered: {content}", {content});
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
        log.debug("Showing the image {keyword}", {keyword});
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
     * The prompt for a generation, assembled by the shared assembleContext with the attachments that go as pixels
     * embedded in. A rewrite or continuation sends the chain up to and including the reply, the scene it was written
     * against so a prefix cache of normal replies also covers it, followed by the instruction, and offers no tools.
     */
    private buildContext(
        conversation: Selectable<Conversation>,
        {leafId, rewriteDirection, continuing}: GenerationRequest,
        /** Whether the model takes images, which decides if attachments are sent or only mentioned. */
        canSeeImages: boolean
    ): Context {
        const rewriting = rewriteDirection !== undefined;
        const instructed = rewriting || continuing === true;
        const {name: characterName} = this.db.findUnique(
            this.db.query.selectFrom("character").select("name").where("id", "=", conversation.characterId)
        );
        const userName = personaName(this.db, conversation.personaId);
        const memories = activeMemories(this.db, conversation.characterId, conversation.id, leafId);
        const imageKeywords = instructed
            ? []
            : this.db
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
        const chain = tree.activePath(leafId).map(entry => entry.message);
        const assembled = assembleContext({
            conversation,
            characterName,
            userName,
            chain,
            lore: characterLore(this.db, conversation.characterId),
            memories: memories.map(memory => memory.content),
            imageKeywords,
            canSeeImages
        });
        const systemPrompt = assembled.systemParts.map(part => part.text).join("\n\n");
        const messages = this.toMessages(assembled);
        if (rewriting) {
            messages.push({
                role: "user",
                content: rewriteInstruction(characterName, rewriteDirection),
                timestamp: Date.now()
            });
        } else if (continuing) {
            messages.push({role: "user", content: continueInstruction(characterName), timestamp: Date.now()});
        }
        return {
            systemPrompt: systemPrompt === "" ? undefined : systemPrompt,
            messages,
            tools: instructed ? undefined : assembled.tools
        };
    }

    /** The assembled messages as pi-ai messages, with the attachments that go as pixels embedded in. */
    private toMessages(assembled: AssembledContext): LlmMessage[] {
        return assembled.messages.map((message): LlmMessage => {
            if (message.role !== "user") {
                return {
                    role: "assistant",
                    content: [{type: "text", text: message.text}],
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
                    timestamp: message.timestamp
                };
            }
            if (message.imageId === undefined) {
                return {role: "user", content: message.text, timestamp: message.timestamp};
            }
            // The row is there as long as the id is: deleting an image nulls the reference.
            const image = this.db.findUnique(
                this.db.query.selectFrom("image").select(["mimeType", "data"]).where("id", "=", message.imageId)
            );
            return {
                role: "user",
                content: [
                    {type: "text", text: message.text},
                    {type: "image", data: toBase64(image.data), mimeType: image.mimeType}
                ],
                timestamp: message.timestamp
            };
        });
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

const elapsedSeconds = (startedAt: number): string => ((Date.now() - startedAt) / 1000).toFixed(1);

/** The token counts for a log line, or a note when the provider did not report them. */
const describeUsage = (message: AssistantMessage): string => {
    const usage = toUsage(message);
    return usage ? `${usage.promptTokens} prompt + ${usage.completionTokens} completion tokens` : "no usage reported";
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
