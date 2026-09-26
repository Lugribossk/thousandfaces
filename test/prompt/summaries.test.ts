import {beforeEach, describe, expect, it} from "vitest";

import {dbNow} from "../../src/data/timestamps.ts";
import type {Database} from "../../src/db/Database.ts";
import type {Completer, Completion} from "../../src/prompt/Completer.ts";
import {activeSummary, recapConversation, splitForSummary, summarizeMessages} from "../../src/prompt/summaries.ts";
import {createTestDatabase} from "../support/utils.tsx";

const names = {char: "Perseus", user: "Danaë"};

describe("activeSummary", () => {
    let db: Database;
    let conversationId: string;

    const insertMessage = (content: string, parentId: string | null) =>
        db.run(
            db.query
                .insertInto("message")
                .values({conversationId, role: "user", content, parentId, completedAt: dbNow})
                .returning("id")
        ).id;
    const insertSummary = (anchorMessageId: string, content: string) =>
        db.run(db.query.insertInto("summary").values({conversationId, anchorMessageId, content}));

    beforeEach(async () => {
        db = await createTestDatabase();
        const {id: characterId} = db.run(
            db.query.insertInto("character").values({name: "Perseus", prompt: ""}).returning("id")
        );
        conversationId = db.run(
            db.query.insertInto("conversation").values({characterId, name: "One", prompt: ""}).returning("id")
        ).id;
    });

    it("picks the summary with the deepest anchor on the branch and none from other branches", () => {
        const root = insertMessage("Root", null);
        const trunk = insertMessage("Trunk", root);
        const kept = insertMessage("Kept branch", trunk);
        const swipedAway = insertMessage("Swiped away", trunk);
        const leaf = insertMessage("Leaf", kept);
        insertSummary(root, "Up to the root");
        insertSummary(kept, "Up to the kept branch");
        insertSummary(swipedAway, "Up to the swiped-away branch");

        expect(activeSummary(db, conversationId, leaf)?.content).toBe("Up to the kept branch");
        expect(activeSummary(db, conversationId, swipedAway)?.content).toBe("Up to the swiped-away branch");
        expect(activeSummary(db, conversationId, trunk)?.content).toBe("Up to the root");
    });

    it("finds nothing when no anchor is on the branch", () => {
        const root = insertMessage("Root", null);
        const other = insertMessage("Other", root);
        const leaf = insertMessage("Leaf", root);
        insertSummary(other, "Elsewhere");

        expect(activeSummary(db, conversationId, leaf)).toBeUndefined();
    });
});

describe("splitForSummary", () => {
    const chain = [
        {id: "a", content: "x".repeat(400)},
        {id: "b", content: "x".repeat(400)},
        {id: "c", content: "x".repeat(400)},
        {id: "d", content: "x".repeat(400)},
        {id: "e", content: null}
    ];

    it("keeps the newest messages up to the kept share of the context and summarizes the rest", () => {
        // A quarter of 1000 tokens is 250, so at 4 characters per token two full messages and the empty one fit the tail.
        const {toSummarize, kept} = splitForSummary(chain, undefined, 1000, 4);
        expect(toSummarize.map(m => m.id)).toEqual(["a", "b"]);
        expect(kept.map(m => m.id)).toEqual(["c", "d", "e"]);
    });

    it("starts after the current anchor and always keeps a couple of messages", () => {
        const {toSummarize, kept} = splitForSummary(chain, "b", 100, 4);
        expect(toSummarize.map(m => m.id)).toEqual(["c"]);
        expect(kept.map(m => m.id)).toEqual(["d", "e"]);
    });

    it("has nothing to summarize when everything fits the tail", () => {
        expect(splitForSummary(chain, undefined, 100000, 4).toSummarize).toEqual([]);
    });
});

describe("summarizeMessages", () => {
    const fakeCompleter = (answer: (completion: Completion) => string): Completer & {prompts: string[]} => {
        const prompts: string[] = [];
        return {
            prompts,
            complete: completion => {
                prompts.push(completion.prompt);
                completion.onPartial?.("partial");
                return Promise.resolve(answer(completion));
            },
            immersionPrompt: () => Promise.resolve("Stay in it.")
        };
    };
    const messages = [
        {role: "user" as const, content: "Hello {{char}}"},
        {role: "assistant" as const, content: "Hail, {{user}}."},
        {role: "assistant" as const, content: null}
    ];

    it("sends the transcript with the names resolved and the previous summary, under the immersion prompt", async () => {
        let systemPrompt: string | undefined;
        const llm = fakeCompleter(completion => {
            systemPrompt = completion.systemPrompt;
            return "  The summary.  ";
        });
        const partials: string[] = [];

        const summary = await summarizeMessages(llm, {
            messages,
            names,
            language: "fr",
            previousSummary: "Before, {{user}} arrived.",
            contextWindow: 32000,
            charsPerToken: 4,
            onPartial: text => partials.push(text)
        });

        expect(summary).toBe("The summary.");
        expect(llm.prompts).toHaveLength(1);
        expect(llm.prompts[0]).toContain("Danaë: Hello Perseus\n\nPerseus: Hail, Danaë.");
        expect(llm.prompts[0]).toContain("to be folded into the new one:\nBefore, Danaë arrived.");
        expect(systemPrompt?.endsWith("Write in French.\n\nStay in it.")).toBe(true);
        expect(partials).toEqual(["partial"]);
    });

    it("folds a stretch that does not fit one request into the summary in several rounds", async () => {
        // Numbered by round, so each request can be seen to carry the round before it.
        const llm: Completer & {prompts: string[]} = fakeCompleter(() => `round ${llm.prompts.length}`);
        const long = Array.from({length: 40}, (_, i) => ({
            role: "user" as const,
            content: `Turn ${i} ${"x".repeat(400)}`
        }));

        // 8k context minus the instructions, two summaries and the reply reserve leaves room for a handful of turns.
        const summary = await summarizeMessages(llm, {
            messages: long,
            names,
            language: "en",
            previousSummary: undefined,
            contextWindow: 8000,
            charsPerToken: 4
        });

        const rounds = llm.prompts.length;
        expect(rounds).toBeGreaterThan(1);
        expect(llm.prompts[0]).not.toContain("folded");
        expect(llm.prompts.at(-1)).toContain(`folded into the new one:\nround ${rounds - 1}`);
        expect(llm.prompts.join("\n")).toContain("Turn 39");
        expect(summary).toBe(`round ${rounds}`);
    });
});

describe("recapConversation", () => {
    const messages = [
        {role: "user" as const, content: "Hello {{char}}"},
        {role: "assistant" as const, content: "Hail, {{user}}."}
    ];

    it("sends the conversation with the summary standing in for the older part, hotter when asked again", async () => {
        const completions: Completion[] = [];
        const llm: Completer = {
            complete: completion => {
                completions.push(completion);
                return Promise.resolve("  They met.  ");
            },
            immersionPrompt: () => Promise.resolve("")
        };
        const input = {messages, names, language: "en", contextWindow: 32000, charsPerToken: 4};

        expect(await recapConversation(llm, {...input, summary: "{{user}} arrived.", again: false})).toBe("They met.");
        await recapConversation(llm, {...input, summary: undefined, again: true});

        expect(completions[0]!.prompt).toContain("to be included in the account:\nDanaë arrived.");
        expect(completions[0]!.prompt).toContain("The rest of the conversation:\n\nDanaë: Hello Perseus");
        expect(completions[1]!.prompt).toContain("The conversation:\n\nDanaë: Hello Perseus");
        expect(completions[1]!.temperature).toBeGreaterThan(completions[0]!.temperature!);
    });
});
