import {describe, expect, it} from "vitest";

import {assembleContext} from "../../src/llm/assembleContext.ts";

const conversation = {prompt: "You are Perseus.", immersionPrompt: "Never break character."};
const message = (role: "user" | "assistant", content: string | null, extra: Record<string, unknown> = {}) => ({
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
            conversation: {prompt: "You are {{char}} talking to {{user}}.", immersionPrompt: ""},
            characterName: "Perseus",
            userName: "Danaë",
            chain: [message("user", "Hello {{char}}")],
            memories: ["{{user}} is brave."],
            imageKeywords: [],
            canSeeImages: false
        });

        expect(assembled.systemParts).toEqual([
            {label: "Conversation prompt", text: "You are Perseus talking to Danaë."},
            {label: "Memories", text: "What Perseus remembers from earlier:\n- Danaë is brave."}
        ]);
        expect(assembled.messages[0].text).toBe("Hello Perseus");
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
            memories: [],
            imageKeywords: [],
            canSeeImages: true
        });
        // The newest three go as pixels, the rest only as a note.
        expect(send.messages.map(m => m.imageId)).toEqual([undefined, undefined, "a2", "a3", "a4"]);
        expect(send.messages[0].text).toBe("First\n\n[The user attached an image here, which is not shown to you.]");
        expect(send.messages[4].text).toBe("Fourth");

        const blind = assembleContext({
            conversation,
            characterName: "P",
            userName: "U",
            chain,
            memories: [],
            imageKeywords: [],
            canSeeImages: false
        });
        expect(blind.messages.every(m => m.imageId === undefined)).toBe(true);
        expect(blind.messages.filter(m => m.text.includes("attached an image")).length).toBe(4);
    });

    it("skips failed replies that produced nothing and offers the image tool when there are keywords", () => {
        const assembled = assembleContext({
            conversation,
            characterName: "Perseus",
            userName: "Danaë",
            chain: [message("user", "Hello"), message("assistant", null)],
            memories: [],
            imageKeywords: ["the shield"],
            canSeeImages: false
        });

        expect(assembled.messages.map(m => m.text)).toEqual(["Hello"]);
        expect(assembled.tools.map(tool => tool.name)).toEqual(["remember", "show_image"]);
    });
});
