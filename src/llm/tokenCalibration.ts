import type {Context, Message} from "@earendil-works/pi-ai";

import {getLogger} from "../app/logging.ts";
import {dbNow} from "../data/timestamps.ts";
import type {Database} from "../db/Database.ts";
import type {DB} from "../db/schema.ts";

import {calibrateCharsPerToken, defaultCharsPerToken} from "./textTokens.ts";

const log = getLogger("llm");

/** The ratio measured for the model so far, or the default before any reply of it has been measured. */
export const charsPerTokenOf = (db: Database<Pick<DB, "tokenCalibration">>, modelId: string | undefined): number =>
    (modelId
        ? db.findOne(db.query.selectFrom("tokenCalibration").select("charsPerToken").where("model", "=", modelId))
        : undefined
    )?.charsPerToken ?? defaultCharsPerToken;

/**
 * Learns from a finished reply: the text of the prompt that was sent against the prompt size the provider reported.
 * Prompts with images are skipped, since the provider counts those in too and their share is only a guess.
 */
export const recordCalibration = (
    db: Database<Pick<DB, "tokenCalibration">>,
    modelId: string,
    context: Context,
    promptTokens: number
): void => {
    const text = contextText(context);
    if (text === undefined) {
        return;
    }
    const previous = db.findOne(db.query.selectFrom("tokenCalibration").selectAll().where("model", "=", modelId));
    const next = calibrateCharsPerToken(previous, {chars: text.length, tokens: promptTokens});
    if (!next || next === previous) {
        return;
    }
    db.run(
        db.query
            .insertInto("tokenCalibration")
            .values({model: modelId, charsPerToken: next.charsPerToken, samples: next.samples})
            .onConflict(oc =>
                oc.column("model").doUpdateSet({
                    charsPerToken: next.charsPerToken,
                    samples: next.samples,
                    updatedAt: dbNow
                })
            )
    );
    log.debug("Calibrated {model} to {charsPerToken} characters per token from {samples} replies", {
        model: modelId,
        charsPerToken: next.charsPerToken.toFixed(2),
        samples: next.samples
    });
};

/**
 * Everything in the prompt that is text, the way the estimates count it: the system prompt, the messages and the tool
 * definitions as JSON. Undefined when an image went along, which cannot be measured this way.
 */
export const contextText = (context: Context): string | undefined => {
    const parts: string[] = [];
    if (context.systemPrompt) {
        parts.push(context.systemPrompt);
    }
    for (const message of context.messages) {
        const text = messageText(message);
        if (text === undefined) {
            return undefined;
        }
        parts.push(text);
    }
    if (context.tools && context.tools.length > 0) {
        parts.push(JSON.stringify(context.tools));
    }
    return parts.join("\n");
};

const messageText = ({content}: Message): string | undefined => {
    if (typeof content === "string") {
        return content;
    }
    const texts: string[] = [];
    for (const block of content) {
        if (typeof block === "string") {
            texts.push(block);
            continue;
        }
        switch (block.type) {
            case "text":
                texts.push(block.text);
                break;
            case "image":
                return undefined;
            case "thinking":
                // Past thinking is dropped from the prompt by the servers measured so far, see .claude/docs/pi-ai-notes.md.
                break;
            case "toolCall":
                texts.push(JSON.stringify(block.arguments));
                break;
            default:
                break;
        }
    }
    return texts.join("\n");
};
