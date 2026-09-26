import {type Selectable, sql} from "kysely";

import type {Database} from "../db/Database.ts";
import type {DB, Message, Summary} from "../db/schema.ts";
import {estimateTextTokens} from "../llm/textTokens.ts";

import type {Completer} from "./Completer.ts";
import {replyReserveTokens} from "./contextBudget.ts";
import {type MacroNames, resolveMacros} from "./macros.ts";
import {
    recapPrompt,
    recapRequest,
    summarizePrompt,
    summarizeRequest,
    withImmersion,
    withLanguage
} from "./promptTexts.ts";

/** A ceiling on the summary itself, above the length the prompt asks for so a slightly long one is not cut mid-sentence. */
export const summaryMaxTokens = 1500;

/**
 * The share of the context the messages kept verbatim after a summary may take. Small enough that summarizing buys
 * real room and the prompt prefix then stays stable for many turns, large enough to keep the recent scene intact.
 */
const keptTailShare = 0.25;

/** However small the context, at least this many of the newest messages stay verbatim so the scene has a shape. */
const minKeptMessages = 2;

/** Summaries come out near the same for any temperature; a low one keeps them from inventing. */
const summaryTemperature = 0.3;

/** Short, since the recaps of all the character's other conversations go into the prompt of every reply. */
const recapMaxTokens = 500;

/** For asking again, since at the summary's temperature a recap comes out word for word the same. */
const recapAgainTemperature = 0.8;

/**
 * The summary that applies when replying to the given message: the one whose anchor is deepest on its chain of parents,
 * i.e. covers the most. None when every anchor is on a branch that was swiped away, in which case the messages go in
 * full again.
 */
export const activeSummary = (
    db: Database<Pick<DB, "message" | "summary">>,
    conversationId: string,
    leafId: string
): Selectable<Summary> | undefined =>
    db.findOne(
        db.query
            .withRecursive("path(id, parentId, depth)", qb =>
                qb
                    .selectFrom("message")
                    .select(["message.id", "message.parentId", sql<number>`0`.as("depth")])
                    .where("message.id", "=", leafId)
                    .unionAll(step =>
                        step
                            .selectFrom("message")
                            .innerJoin("path", "path.parentId", "message.id")
                            .select(["message.id", "message.parentId", sql<number>`path.depth + 1`.as("depth")])
                    )
            )
            .selectFrom("summary")
            .innerJoin("path", "path.id", "summary.anchorMessageId")
            .selectAll("summary")
            .where("summary.conversationId", "=", conversationId)
            .orderBy("path.depth")
            .orderBy("summary.createdAt", "desc")
            .limit(1)
    );

/** What a compaction would summarize and what it would keep, so the dialog can say so before the model is asked. */
export type SummarySplit<T> = {
    /** The messages after the current summary's anchor that would be folded into the new one, oldest first. */
    toSummarize: T[];
    /** The newest messages, which stay in the prompt as they are. */
    kept: T[];
};

/**
 * Splits the active branch for a compaction: everything after the current summary's anchor except a tail of the newest
 * messages that fits the kept share of the context. Messages the current summary already covers are left out, since
 * that summary goes along to the model instead.
 */
export const splitForSummary = <T extends Pick<Selectable<Message>, "id" | "content">>(
    chain: T[],
    anchorMessageId: string | undefined,
    contextWindow: number,
    charsPerToken: number
): SummarySplit<T> => {
    const anchorIndex = anchorMessageId ? chain.findIndex(message => message.id === anchorMessageId) : -1;
    const uncovered = chain.slice(anchorIndex + 1);
    const keepTokens = contextWindow * keptTailShare;
    let kept = 0;
    let tokens = 0;
    for (let i = uncovered.length - 1; i >= 0; i--) {
        tokens += estimateTextTokens(uncovered[i]!.content ?? "", charsPerToken);
        if (tokens > keepTokens && kept >= minKeptMessages) {
            break;
        }
        kept++;
    }
    return {toSummarize: uncovered.slice(0, uncovered.length - kept), kept: uncovered.slice(uncovered.length - kept)};
};

type FoldInput = {
    messages: Pick<Selectable<Message>, "role" | "content">[];
    names: MacroNames;
    language: string;
    contextWindow: number;
    charsPerToken: number;
    onPartial?: (text: string) => void;
    signal?: AbortSignal;
};

/**
 * Asks the model for the story so far: the previous summary, if any, folded together with the given messages. Messages
 * that do not fit one request along with the instructions and the previous summary go in several rounds, each
 * folding its part into the summary of the rounds before, so the summary of a long stretch fits a small context too.
 * Rejects when the model fails; partial text goes to onPartial as it streams.
 */
export const summarizeMessages = async (
    llm: Completer,
    {previousSummary, ...input}: FoldInput & {previousSummary: string | undefined}
): Promise<string> =>
    foldMessages(llm, input, {
        instructions: summarizePrompt,
        request: (earlier, transcript) =>
            summarizeRequest({
                characterName: input.names.char,
                userName: input.names.user,
                previousSummary: earlier,
                transcript
            }),
        earlier: previousSummary,
        temperature: summaryTemperature,
        maxTokens: summaryMaxTokens
    });

/**
 * Asks the model for a short account of a finished conversation, for the character to remember in later ones. The
 * conversation's summary, if any, stands in for the messages it covers, and a long conversation goes in rounds like a
 * summary does. Rejects when the model fails; partial text goes to onPartial as it streams.
 */
export const recapConversation = async (
    llm: Completer,
    {
        summary,
        again,
        ...input
    }: FoldInput & {
        summary: string | undefined;
        /** Whether this is another take on a recap already written, which then comes out differently. */
        again: boolean;
    }
): Promise<string> =>
    foldMessages(llm, input, {
        instructions: recapPrompt,
        request: (earlier, transcript) =>
            recapRequest({characterName: input.names.char, userName: input.names.user, earlier, transcript}),
        earlier: summary,
        temperature: again ? recapAgainTemperature : summaryTemperature,
        maxTokens: recapMaxTokens
    });

const foldMessages = async (
    llm: Completer,
    {messages, names, language, contextWindow, charsPerToken, onPartial, signal}: FoldInput,
    {
        instructions,
        request,
        earlier,
        temperature,
        maxTokens
    }: {
        instructions: string;
        /** The user message for one round, given the answer of the round before or the text the caller started from. */
        request: (earlier: string | undefined, transcript: string) => string;
        earlier: string | undefined;
        temperature: number;
        maxTokens: number;
    }
): Promise<string> => {
    const systemPrompt = withImmersion(withLanguage(instructions, language), await llm.immersionPrompt());
    const lines = messages
        .filter(message => message.content !== null)
        .map(
            message => `${message.role === "user" ? names.user : names.char}: ${resolveMacros(message.content!, names)}`
        );
    // What the request has to leave for everything but the transcript: the instructions, the earlier text in, which is
    // at most a summary, and the answer out.
    const overhead =
        estimateTextTokens(systemPrompt, charsPerToken) + summaryMaxTokens + maxTokens + replyReserveTokens;
    const chunkTokens = Math.max(summaryMaxTokens, contextWindow - overhead);
    const chunkChars = Math.floor(chunkTokens * charsPerToken);
    // A saved summary may hold the name macros, which the model must not see literally.
    let answer = earlier === undefined ? undefined : resolveMacros(earlier, names);
    for (const chunk of chunkLines(lines, chunkChars)) {
        answer = (
            await llm.complete({
                systemPrompt,
                prompt: request(answer, chunk.join("\n\n")),
                temperature,
                maxTokens,
                onPartial,
                signal
            })
        ).trim();
    }
    return answer ?? "";
};

/** Groups the lines into runs of at most the given length; a single line longer than that is cut down to it. */
const chunkLines = (lines: string[], maxChars: number): string[][] => {
    const chunks: string[][] = [];
    let current: string[] = [];
    let length = 0;
    for (const line of lines) {
        const fitted = line.length > maxChars ? `${line.slice(0, maxChars)} [...]` : line;
        if (current.length > 0 && length + fitted.length > maxChars) {
            chunks.push(current);
            current = [];
            length = 0;
        }
        current.push(fitted);
        length += fitted.length;
    }
    if (current.length > 0) {
        chunks.push(current);
    }
    return chunks;
};
