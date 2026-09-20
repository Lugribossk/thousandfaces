import {describe, expect, it} from "vitest";

import {assembleContext} from "../../src/prompt/assembleContext.ts";

const conversation = {
    prompt: "You are Perseus.",
    immersionPrompt: "Never break character.",
    reminderPrompt: "",
    thinkingPrefill: ""
};
let nextId = 0;
const message = (role: "user" | "assistant", content: string | null, extra: Record<string, unknown> = {}) => ({
    id: `m${++nextId}`,
    role,
    content,
    createdAt: "2026-09-06 12:00:00.000",
    attachmentImageId: null,
    model: null,
    ...extra
});

describe("assembleContext", () => {
    it("builds the system prompt parts in order and leaves empty ones out", () => {
        const assembled = assembleContext({
            conversation,
            characterName: "Perseus",
            userName: "Danaë",
            chain: [message("user", "Hello")],
            lore: [],
            memories: [],
            imageKeywords: [],
            canSeeImages: false
        });

        expect(assembled.systemParts).toEqual([
            {label: "Conversation prompt", text: "You are Perseus."},
            {label: "Immersion prompt", text: "Never break character."}
        ]);
        expect(assembled.tools.map(tool => tool.name)).toEqual(["remember"]);
    });

    it("resolves the name macros in the parts and the messages", () => {
        const assembled = assembleContext({
            conversation: {
                prompt: "You are {{char}} talking to {{user}}.",
                immersionPrompt: "",
                reminderPrompt: "",
                thinkingPrefill: ""
            },
            characterName: "Perseus",
            userName: "Danaë",
            chain: [message("user", "Hello {{char}}")],
            lore: [],
            memories: ["{{user}} is brave."],
            imageKeywords: [],
            canSeeImages: false
        });

        expect(assembled.systemParts).toEqual([
            {label: "Conversation prompt", text: "You are Perseus talking to Danaë."},
            {label: "Memories", text: "What Perseus remembers from earlier:\n- Danaë is brave."}
        ]);
        expect(assembled.messages[0]!.text).toBe("Hello Perseus");
    });

    it("puts the lore the newest messages call for after the conversation prompt", () => {
        const lore = (content: string, keys: string[]) => ({
            keys,
            secondaryKeys: [],
            selectiveLogic: "and_any" as const,
            content,
            constant: 0 as const,
            useRegex: 0 as const,
            order: 100
        });
        const assembled = assembleContext({
            conversation,
            characterName: "Perseus",
            userName: "Danaë",
            chain: [
                message("user", "Old talk of Argos"),
                message("assistant", "Yes."),
                message("user", "A"),
                message("assistant", "B"),
                message("user", "C"),
                message("assistant", "Well, {{user}}?")
            ],
            lore: [lore("Argos lore.", ["Argos"]), lore("{{char}} lore.", ["Danaë"])],
            memories: [],
            imageKeywords: [],
            canSeeImages: false
        });

        // Argos is beyond the scanned messages; the persona name matches because macros are resolved before scanning.
        expect(assembled.systemParts.map(part => part.label)).toEqual([
            "Conversation prompt",
            "Lore",
            "Immersion prompt"
        ]);
        expect(assembled.systemParts[1]!.text).toBe("Background on the world and its people:\n\nPerseus lore.");
    });

    it("sends the newest attachments as pixels and only mentions the rest", () => {
        const chain = [
            message("user", "First", {attachmentImageId: "a1"}),
            message("assistant", "Hm."),
            message("user", "Second", {attachmentImageId: "a2"}),
            message("user", "Third", {attachmentImageId: "a3"}),
            message("user", "Fourth", {attachmentImageId: "a4"})
        ];
        const send = assembleContext({
            conversation,
            characterName: "P",
            userName: "U",
            chain,
            lore: [],
            memories: [],
            imageKeywords: [],
            canSeeImages: true
        });
        // The newest three go as pixels, the rest only as a note.
        expect(send.messages.map(m => m.imageId)).toEqual([undefined, undefined, "a2", "a3", "a4"]);
        expect(send.messages[0]!.text).toBe("First\n\n[The user attached an image here, which is not shown to you.]");
        expect(send.messages[4]!.text).toBe("Fourth");

        const blind = assembleContext({
            conversation,
            characterName: "P",
            userName: "U",
            chain,
            lore: [],
            memories: [],
            imageKeywords: [],
            canSeeImages: false
        });
        expect(blind.messages.every(m => m.imageId === undefined)).toBe(true);
        expect(blind.messages.filter(m => m.text.includes("attached an image")).length).toBe(4);
    });

    it("puts the reminder under the newest user message unless told not to or the chain ends otherwise", () => {
        const reminding = {...conversation, reminderPrompt: "[Write only {{char}}'s turn.]"};
        const base = {
            conversation: reminding,
            characterName: "Perseus",
            userName: "Danaë",
            lore: [],
            memories: [],
            imageKeywords: [],
            canSeeImages: false
        };

        const reply = assembleContext({...base, chain: [message("assistant", "Hail."), message("user", "Hello")]});
        expect(reply.messages.map(m => m.text)).toEqual(["Hail.", "Hello\n\n[Write only Perseus's turn.]"]);

        const instructed = assembleContext({...base, chain: [message("user", "Hello")], withReminder: false});
        expect(instructed.messages[0]!.text).toBe("Hello");

        const afterReply = assembleContext({...base, chain: [message("user", "Hello"), message("assistant", "Hail.")]});
        expect(afterReply.messages.map(m => m.text)).toEqual(["Hello", "Hail."]);
    });

    it("makes the reminder a system message of its own when the server takes one in the history", () => {
        const base = {
            conversation: {...conversation, reminderPrompt: "[Write only {{char}}'s turn.]"},
            characterName: "Perseus",
            userName: "Danaë",
            lore: [],
            memories: [],
            imageKeywords: [],
            canSeeImages: false,
            reminderAsSystem: true
        };

        const reply = assembleContext({...base, chain: [message("assistant", "Hail."), message("user", "Hello")]});
        expect(reply.messages.map(m => [m.role, m.text])).toEqual([
            ["assistant", "Hail."],
            ["user", "Hello"],
            ["system", "[Write only Perseus's turn.]"]
        ]);

        const afterReply = assembleContext({...base, chain: [message("user", "Hello"), message("assistant", "Hail.")]});
        expect(afterReply.messages.map(m => m.role)).toEqual(["user", "assistant"]);
    });

    it("resolves the thinking prefill only when the server continues thinking", () => {
        const base = {
            conversation: {...conversation, thinkingPrefill: "I am {{char}}, and {{user}} just said:"},
            characterName: "Perseus",
            userName: "Danaë",
            chain: [message("user", "Hello")],
            lore: [],
            memories: [],
            imageKeywords: [],
            canSeeImages: false
        };

        expect(assembleContext({...base, withThinkingPrefill: true}).thinkingPrefill).toBe(
            "I am Perseus, and Danaë just said:"
        );
        expect(assembleContext(base).thinkingPrefill).toBeUndefined();
        expect(
            assembleContext({
                ...base,
                conversation: {...conversation, thinkingPrefill: "  "},
                withThinkingPrefill: true
            }).thinkingPrefill
        ).toBeUndefined();
    });

    it("replaces the chain up to the summary's anchor with the summary, and ignores an anchor off the chain", () => {
        const chain = [
            message("assistant", "Hail."),
            message("user", "Old talk"),
            message("assistant", "Old reply"),
            message("user", "New talk")
        ];
        const base = {
            conversation,
            characterName: "Perseus",
            userName: "Danaë",
            chain,
            lore: [],
            memories: [],
            imageKeywords: [],
            canSeeImages: false
        };

        const summarized = assembleContext({
            ...base,
            summary: {anchorMessageId: chain[2]!.id, content: "{{user}} and {{char}} talked of old things."}
        });
        expect(summarized.systemParts.map(part => part.label)).toEqual([
            "Conversation prompt",
            "Story so far",
            "Immersion prompt"
        ]);
        expect(summarized.systemParts[1]!.text).toBe(
            "What has happened so far, before the messages below:\nDanaë and Perseus talked of old things."
        );
        expect(summarized.messages.map(m => m.text)).toEqual(["New talk"]);

        const offBranch = assembleContext({...base, summary: {anchorMessageId: "elsewhere", content: "Nope."}});
        expect(offBranch.systemParts.map(part => part.label)).toEqual(["Conversation prompt", "Immersion prompt"]);
        expect(offBranch.messages).toHaveLength(4);
    });

    it("skips failed replies that produced nothing and offers the image tool when there are keywords", () => {
        const assembled = assembleContext({
            conversation,
            characterName: "Perseus",
            userName: "Danaë",
            chain: [message("user", "Hello"), message("assistant", null)],
            lore: [],
            memories: [],
            imageKeywords: ["the shield"],
            canSeeImages: false
        });

        expect(assembled.messages.map(m => m.text)).toEqual(["Hello"]);
        expect(assembled.tools.map(tool => tool.name)).toEqual(["remember", "show_image"]);
    });
});
