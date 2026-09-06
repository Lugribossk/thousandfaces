import {describe, expect, it} from "vitest";

import {describeContext} from "../../src/llm/describeContext.ts";

describe("describeContext", () => {
    it("writes out the system prompt, every message and the tool names", () => {
        const text = describeContext({
            systemPrompt: "You are a test.",
            messages: [
                {role: "user", content: "Hello", timestamp: 0},
                {
                    role: "assistant",
                    content: [
                        {type: "thinking", thinking: "Hm."},
                        {type: "toolCall", id: "1", name: "remember", arguments: {content: "greeted"}}
                    ],
                    api: "",
                    provider: "",
                    model: "m",
                    usage: {
                        input: 0,
                        output: 0,
                        cacheRead: 0,
                        cacheWrite: 0,
                        totalTokens: 0,
                        cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0}
                    },
                    stopReason: "toolUse",
                    timestamp: 0
                },
                {
                    role: "toolResult",
                    toolCallId: "1",
                    toolName: "remember",
                    content: [{type: "text", text: "Remembered."}],
                    isError: false,
                    timestamp: 0
                }
            ],
            tools: [{name: "remember", description: "", parameters: {type: "object"}}]
        });
        expect(text).toBe(
            [
                "--- system\nYou are a test.",
                "--- user\nHello",
                '--- assistant\n[thinking]\nHm.\n[call remember {"content":"greeted"}]',
                "--- tool result from remember\nRemembered.",
                "--- tools\nremember"
            ].join("\n\n")
        );
    });

    it("replaces image data with its size", () => {
        const text = describeContext({
            messages: [
                {
                    role: "user",
                    content: [
                        {type: "text", text: "Look"},
                        {type: "image", data: "A".repeat(4096), mimeType: "image/png"}
                    ],
                    timestamp: 0
                }
            ]
        });
        expect(text).toBe("--- user\nLook\n[image image/png, 3 kB]");
    });
});
