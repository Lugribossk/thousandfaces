import {type AssistantMessage, type Context, createModels} from "@earendil-works/pi-ai";
import type {Selectable} from "kysely";

import {getLogger} from "../app/logging.ts";
import {toBase64} from "../data/bytes.ts";
import {errorMessage} from "../data/errors.ts";
import {dbNow} from "../data/timestamps.ts";
import type {Database} from "../db/Database.ts";
import type {Connection, Conversation} from "../db/schema.ts";
import type {Completion} from "../prompt/Completer.ts";
import type {AssembledContext} from "../prompt/assembleContext.ts";
import {estimatePromptSize, fitInContext, replyReserveTokens} from "../prompt/contextBudget.ts";
import {joinContinuation} from "../prompt/continuation.ts";
import {conversationPrompt, type PromptExtras} from "../prompt/conversationPrompt.ts";
import {matchModelProfile} from "../prompt/modelProfiles.ts";
import {parseSamplingParams} from "../prompt/samplingParams.ts";
import {runTools} from "../prompt/tools.ts";

import type {ActiveModelStore} from "./ActiveModelStore.ts";
import {GenerationProfile} from "./GenerationProfile.ts";
import {noPayloadFeatures, type ResolvedModel} from "./ResolvedModel.ts";
import {readApiKey} from "./apiKeys.ts";
import {describeContext} from "./describeContext.ts";
import {estimateImageTokens} from "./imageTokens.ts";
import {hasExtras, openaiPayloadHook} from "./payloadHook.ts";
import {formatTokens} from "./textTokens.ts";
import {charsPerTokenOf, recordCalibration} from "./tokenCalibration.ts";

const log = getLogger("llm");
/** The complete prompts as they go out, at trace level so nothing shows them by default, see logging.ts. */
const promptLog = getLogger("llm", "prompt");

/**
 * Every write re-renders the streaming message, so deltas are batched up rather than written one by one. A timer cannot
 * line up with the display's frames anyway, and 20 updates a second reads as smooth at the token rate of a local model.
 */
const flushIntervalMs = 50;

/**
 * How many times the model gets to continue after a reply that only called tools and wrote no prose. Gemma 4 12b often
 * answers a tool result with one more tool call before writing, so one is too few; the cap stops it from looping.
 */
const maxToolContinuations = 2;

type Generation = {conversationId: string; messageId: string};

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

/** How many tokens a reply and the prompt leading up to it took, when the provider reports it. */
type Usage = {promptTokens: number; completionTokens: number};

/**
 * The app's single entry point to the language model: generates assistant replies with the active connection, streaming
 * them into the message table. Only one reply is generated at a time. Components observe the state through useLlm() and
 * the message rows through useDb().
 */
export class Llm {
    /** Which model the requests go to, shared with the components that show it. */
    readonly activeModel: ActiveModelStore;
    private readonly db: Database;
    private readonly models = createModels();
    private readonly listeners = new Set<() => void>();
    private current: {generation: Generation; abort: AbortController} | undefined;
    private flushTimer: ReturnType<typeof setTimeout> | undefined;

    constructor(db: Database, activeModel: ActiveModelStore) {
        this.db = db;
        this.activeModel = activeModel;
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

        const connection = this.activeModel.connection();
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
        // Replaced by stream() with the text as it stands, so an exception part way keeps what was streamed instead of wiping it.
        const progress = {text: () => existing};
        const abort = new AbortController();
        this.current = {generation: {conversationId, messageId}, abort};
        this.notify();
        const profile = new GenerationProfile();
        let modelResolved = false;

        try {
            const {connection: active, resolved} = await this.activeModel.resolveActive(abort.signal);
            modelResolved = true;
            profile.phase("resolve model");
            this.models.setProvider(resolved.provider);
            const features = resolved.features ?? noPayloadFeatures;
            const {context, assembled, extras} = conversationPrompt(this.db, conversation, request, {
                canSeeImages: resolved.model.input.includes("image"),
                systemInHistory: features.systemInHistory,
                // Without thinking the chat template renders no thinking block, so there would be nothing to continue.
                thinkingPrefill: features.thinkingPrefill && active.thinking === 1
            });
            this.checkFit(assembled, resolved.model);
            profile.phase("build prompt");
            resolved.prepare?.(context);
            log.debug(
                "Generating reply {messageId} in conversation {conversationId} with {model} from {messages} messages, rewrite: {rewrite}, continue: {continue}, extras: {extras}",
                {
                    messageId,
                    conversationId,
                    model: resolved.model.id,
                    messages: context.messages.length,
                    rewrite: request.rewriteDirection !== undefined,
                    continue: request.continuing === true,
                    extras: Object.entries(extras)
                        .filter(([, value]) => value)
                        .map(([key]) => key)
                }
            );
            await this.stream(
                messageId,
                progress,
                resolved,
                context,
                extras,
                active,
                conversation,
                abort.signal,
                profile
            );
        } catch (error) {
            const message = abort.signal.aborted ? "Stopped." : errorMessage(error);
            log.warn("Generating reply {messageId} failed", {messageId});
            // The provider's error text can repeat parts of the request.
            log.debug("Generating reply {messageId} failed: {message}", {messageId, message});
            // Later failures are the prompt's or the request's own; the stream forgets the model itself when it fails.
            if (!modelResolved) {
                this.activeModel.forget();
            }
            this.finish(messageId, {...progress.text(), error: message});
            profile.phase("failed", {color: "error"});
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
     * Refuses a prompt that leaves the model no room to reply, before the server truncates it or errors in its own
     * way. Skipped when the context size is not known.
     */
    private checkFit(assembled: AssembledContext, model: ResolvedModel["model"]): void {
        if (model.contextWindow <= 0) {
            return;
        }
        const size = estimatePromptSize(assembled, charsPerTokenOf(this.db, model.id), imageId =>
            this.imageTokens(model.id, imageId)
        );
        const fit = fitInContext(size.total, model.contextWindow);
        if (fit.state === "over") {
            throw new Error(
                `The conversation no longer fits the model's context: about ${formatTokens(size.total)} of ` +
                    `${formatTokens(model.contextWindow)} tokens, with ${formatTokens(replyReserveTokens)} needed for ` +
                    "the reply. Summarize older messages to make room."
            );
        }
    }

    private imageTokens(modelId: string, imageId: string): number {
        const image = this.db.findOne(
            this.db.query.selectFrom("image").select(["width", "height"]).where("id", "=", imageId)
        );
        return image ? estimateImageTokens(modelId, image.width, image.height) : 0;
    }

    /**
     * A one-off answer from the active connection for utilities like naming a conversation, returned as text and stored
     * nowhere. Runs alongside a reply being generated, without tools or thinking. Rejects when it fails.
     */
    async complete({
        systemPrompt,
        prompt,
        images,
        temperature,
        maxTokens,
        onPartial,
        signal = new AbortController().signal
    }: Completion): Promise<string> {
        const {connection, resolved} = await this.activeModel.resolveActive(signal);
        if (images && images.length > 0 && !resolved.model.input.includes("image")) {
            throw new Error("The model cannot see images.");
        }
        this.models.setProvider(resolved.provider);
        const content =
            images && images.length > 0
                ? [
                      {type: "text" as const, text: prompt},
                      ...images.map(image => ({
                          type: "image" as const,
                          data: toBase64(image.data),
                          mimeType: image.mimeType
                      }))
                  ]
                : prompt;
        const context: Context = {systemPrompt, messages: [{role: "user", content, timestamp: Date.now()}]};
        resolved.prepare?.(context);
        const startedAt = Date.now();
        if (promptLog.isEnabledFor("trace")) {
            promptLog.trace("Completion with {model}:\n{prompt}", {
                model: resolved.model.id,
                prompt: describeContext(context)
            });
        }
        const events = this.models.streamSimple(resolved.model, context, {
            signal,
            apiKey: await readApiKey(connection.apiKey),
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
     * The immersion prompt of the profile matching the active model, empty when there is no connection, no profile or
     * none matched. The character and scenario creators append it so their content does not get hedged away.
     */
    async immersionPrompt(): Promise<string> {
        const active = await this.activeModel.promise();
        if (!active.modelNames) {
            return "";
        }
        const profiles = this.db.findAll(this.db.query.selectFrom("modelProfile").selectAll());
        return matchModelProfile(profiles, active.modelNames)?.immersionPrompt ?? "";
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

    private async stream(
        messageId: string,
        /** Returns what the message had before, which the streamed text is appended to. Empty for a fresh reply. */
        progress: {text: () => ExistingText},
        {model}: ResolvedModel,
        context: Context,
        extras: PromptExtras,
        connection: Selectable<Connection>,
        conversation: Selectable<Conversation>,
        signal: AbortSignal,
        profile: GenerationProfile
    ): Promise<void> {
        const existing = progress.text();
        let streamed = "";
        let streamedThinking = "";
        let responseModel = model.id;
        let toolContinuations = 0;
        const startedAt = Date.now();
        const text = (): ExistingText => ({
            content: joinContinuation(existing.content, streamed),
            thinking: [existing.thinking, streamedThinking].filter(part => part !== "").join("\n\n")
        });
        progress.text = text;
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
        // Reset per request, so a tool continuation times its own wait for the model to start answering.
        let waiting = true;

        const options = {
            signal,
            apiKey: await readApiKey(connection.apiKey),
            // Only on/off is configurable, the level is left at the provider's middle setting.
            reasoning: connection.thinking === 1 ? ("medium" as const) : undefined,
            temperature: conversation.temperature ?? undefined,
            samplingParams: parseSamplingParams(conversation.samplingParams),
            // Also on tool continuations: the reminder keeps its place after the newest user message, and the model
            // thinks again after a tool result, with the prefill continued there just like in a fresh turn.
            onPayload: hasExtras(extras) ? openaiPayloadHook(extras) : undefined
        };
        const request = () => {
            if (promptLog.isEnabledFor("trace")) {
                promptLog.trace("Reply {messageId} with {model} {options}:\n{prompt}", {
                    messageId,
                    model: model.id,
                    options: {
                        reasoning: options.reasoning,
                        temperature: options.temperature,
                        samplingParams: options.samplingParams
                    },
                    prompt: describeContext(context, extras)
                });
            }
            return this.models.streamSimple(model, context, options);
        };
        // Loops only when the model ends a turn with tool calls and no prose, to give it a go at the prose.
        for (let events = request(); ;) {
            let next: typeof events | undefined;
            for await (const event of events) {
                if (waiting && (event.type === "text_delta" || event.type === "thinking_delta")) {
                    waiting = false;
                    profile.phase("wait for first token", {color: "warning"});
                }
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
                        const usage = toUsage(event.message);
                        // Still waiting means no delta ever arrived, so the request was all wait and nothing streamed.
                        profile.phase(waiting ? "wait for reply" : "stream", {
                            properties: [
                                ["Model", responseModel],
                                ["Tokens", describeUsage(event.message)]
                            ]
                        });
                        const results = runTools(this.db, messageId, conversation.characterId, event.message);
                        if (results.length > 0) {
                            profile.phase("run tools", {properties: [["Calls", String(results.length)]]});
                        }
                        const onlyTools = results.length > 0 && streamed === "";
                        if (onlyTools && toolContinuations < maxToolContinuations) {
                            toolContinuations++;
                            log.debug("Reply {messageId} only called tools, continuing ({continuations})", {
                                messageId,
                                continuations: toolContinuations
                            });
                            context.messages.push(event.message, ...results);
                            next = request();
                            waiting = true;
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
                        this.finish(messageId, {
                            ...text(),
                            model: responseModel,
                            usage,
                            error: onlyTools ? "The model only called tools and wrote no text." : undefined
                        });
                        // Keyed by the configured id, which the estimates look up; the server may report another name.
                        if (usage) {
                            recordCalibration(this.db, model.id, context, usage.promptTokens);
                        }
                        break;
                    }
                    case "error": {
                        responseModel = event.error.responseModel ?? event.error.model;
                        profile.phase("failed", {color: "error", properties: [["Model", responseModel]]});
                        const error =
                            event.error.stopReason === "aborted"
                                ? "Stopped."
                                : (event.error.errorMessage ?? "Unknown error.");
                        log.warn("Reply {messageId} with {model} failed after {seconds}s", {
                            messageId,
                            model: responseModel,
                            seconds: elapsedSeconds(startedAt)
                        });
                        // The provider's error text can repeat parts of the request.
                        log.debug("Reply {messageId} failed: {error}", {messageId, error});
                        this.activeModel.forget();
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
