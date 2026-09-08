import type {Selectable} from "kysely";

import type {Database} from "../db/Database.ts";
import type {DB, LoreEntry} from "../db/schema.ts";
import {estimateTextTokens} from "../llm/textTokens.ts";

/** What the keyword scan needs of an entry. */
export type LoreCandidate = Pick<
    Selectable<LoreEntry>,
    "keys" | "secondaryKeys" | "selectiveLogic" | "content" | "constant" | "useRegex" | "order"
>;

/**
 * How many of the newest messages are scanned for keywords. SillyTavern's default of two is tuned for short chat turns;
 * roleplay turns are longer and a topic stays around for a few of them.
 */
export const loreScanDepth = 4;

/** The most the lore part may take, so a chatty book cannot crowd out the conversation on a small context. */
export const loreTokenBudget = 1500;

/** The enabled entries of every lorebook linked to the character, in insertion order. */
export const characterLore = (
    db: Database<Pick<DB, "characterLorebook" | "loreEntry">>,
    characterId: string
): LoreCandidate[] =>
    db.findAll(
        db.query
            .selectFrom("loreEntry")
            .innerJoin("characterLorebook", "characterLorebook.lorebookId", "loreEntry.lorebookId")
            .select([
                "loreEntry.keys",
                "loreEntry.secondaryKeys",
                "loreEntry.selectiveLogic",
                "loreEntry.content",
                "loreEntry.constant",
                "loreEntry.useRegex",
                "loreEntry.order"
            ])
            .where("characterLorebook.characterId", "=", characterId)
            .where("loreEntry.enabled", "=", 1)
            .orderBy("loreEntry.order")
            .orderBy("loreEntry.createdAt")
    );

/** A key written as /pattern/flags, SillyTavern's way of marking a regex key; anything else is a bare pattern. */
const regexKey = (key: string): RegExp | undefined => {
    const [, pattern, flags] = key.match(/^\/(.+)\/([a-z]*)$/) ?? [];
    try {
        return pattern !== undefined && flags !== undefined
            ? new RegExp(pattern, flags.includes("i") ? flags : `${flags}i`)
            : new RegExp(key, "i");
    } catch {
        return undefined;
    }
};

const keyMatches = (key: string, text: string, useRegex: boolean): boolean => {
    const trimmed = key.trim();
    if (trimmed === "") {
        return false;
    }
    if (useRegex) {
        return regexKey(trimmed)?.test(text) ?? false;
    }
    return text.toLowerCase().includes(trimmed.toLowerCase());
};

/** Whether the entry's keywords appear in the scanned text, or it is constant. */
const activates = (entry: LoreCandidate, text: string): boolean => {
    if (entry.constant === 1) {
        return true;
    }
    const useRegex = entry.useRegex === 1;
    if (!entry.keys.some(key => keyMatches(key, text, useRegex))) {
        return false;
    }
    const secondary = entry.secondaryKeys.filter(key => key.trim() !== "");
    if (secondary.length === 0) {
        return true;
    }
    const hits = secondary.filter(key => keyMatches(key, text, useRegex)).length;
    switch (entry.selectiveLogic) {
        case "and_any":
            return hits > 0;
        case "and_all":
            return hits === secondary.length;
        case "not_any":
            return hits === 0;
        case "not_all":
            return hits < secondary.length;
    }
};

/**
 * The contents of the entries that apply to the scanned text, in prompt order: ascending by order, so higher goes later
 * and closer to the chat. When they exceed the budget, the lowest orders are dropped first, the same priority
 * SillyTavern gives.
 */
export const selectLore = (entries: LoreCandidate[], scannedText: string): string[] => {
    const active = entries.filter(entry => entry.content.trim() !== "" && activates(entry, scannedText));
    const byPriority = [...active].sort((a, b) => b.order - a.order);
    const kept = new Set<LoreCandidate>();
    let used = 0;
    for (const entry of byPriority) {
        const tokens = estimateTextTokens(entry.content);
        if (used + tokens > loreTokenBudget) {
            continue;
        }
        used += tokens;
        kept.add(entry);
    }
    return active
        .filter(entry => kept.has(entry))
        .sort((a, b) => a.order - b.order)
        .map(entry => entry.content.trim());
};

/** The prompt section with the lore that applies, or undefined when none does so nothing is appended. */
export const lorePrompt = (contents: string[]): string | undefined => {
    if (contents.length === 0) {
        return undefined;
    }
    return ["Background on the world and its people:", ...contents].join("\n\n");
};
