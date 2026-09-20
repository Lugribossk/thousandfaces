import {sumBy} from "es-toolkit";

import {estimateTextTokens} from "../llm/textTokens.ts";

import type {AssembledContext, PromptMessage} from "./assembleContext.ts";

/**
 * What the prompt has to leave free in the context: a reply with its thinking, which local models spend a thousand
 * tokens on, and the summary a compaction has to write once the prompt has grown to the limit.
 */
export const replyReserveTokens = 2000;

/** Above this share of the limit the user is nudged to summarize before sending stops working. */
const nearlyFullShare = 0.9;

/** When the context size is not known, a small local model's is assumed for sizing the summary and the kept tail. */
export const fallbackContextWindow = 8192;

/** The labels of the system prompt parts carrying the summary and the memories, for the size breakdown to show apart. */
export const summaryPartLabel = "Story so far";
export const memoriesPartLabel = "Memories";

/** The estimated tokens of a prompt, split the way the context usage shows them. */
export type PromptSize = {
    parts: {label: string; tokens: number}[];
    messageTokens: number;
    imageTokens: number;
    toolTokens: number;
    /** The thinking prefill's, 0 when there is none. */
    prefillTokens: number;
    total: number;
};

/** The estimated tokens of a message: its text plus the image sent with it, when one is. */
export const estimateMessageTokens = (
    message: PromptMessage,
    charsPerToken: number,
    imageTokens: (imageId: string) => number
): number => estimateTextTokens(message.text, charsPerToken) + (message.imageId ? imageTokens(message.imageId) : 0);

/**
 * How big the assembled prompt is at the model's measured characters per token. Images are estimated per model family
 * by the given function, since their cost has nothing to do with text length.
 */
export const estimatePromptSize = (
    assembled: AssembledContext,
    charsPerToken: number,
    imageTokens: (imageId: string) => number
): PromptSize => {
    const parts = assembled.systemParts.map(part => ({
        label: part.label,
        tokens: estimateTextTokens(part.text, charsPerToken)
    }));
    const images = sumBy(assembled.messages, message => (message.imageId ? imageTokens(message.imageId) : 0));
    const messageTokens = sumBy(assembled.messages, message => estimateTextTokens(message.text, charsPerToken));
    const toolTokens =
        assembled.tools.length === 0 ? 0 : estimateTextTokens(JSON.stringify(assembled.tools), charsPerToken);
    const prefillTokens = assembled.thinkingPrefill ? estimateTextTokens(assembled.thinkingPrefill, charsPerToken) : 0;
    const total = sumBy(parts, part => part.tokens) + messageTokens + images + toolTokens + prefillTokens;
    return {parts, messageTokens, imageTokens: images, toolTokens, prefillTokens, total};
};

export type ContextFit = {
    /** Over means a reply would not fit and sending is refused; nearly means it is time to summarize. */
    state: "fits" | "nearly" | "over";
    /** The most the prompt may take, the context minus the reserve. */
    limit: number;
};

/** Whether a prompt of the given size leaves the model room to reply within its context. */
export const fitInContext = (promptTokens: number, contextWindow: number): ContextFit => {
    const limit = Math.max(0, contextWindow - replyReserveTokens);
    if (promptTokens > limit) {
        return {state: "over", limit};
    }
    if (promptTokens > limit * nearlyFullShare) {
        return {state: "nearly", limit};
    }
    return {state: "fits", limit};
};
