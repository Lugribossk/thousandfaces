import {describe, expect, it} from "vitest";

import {hasExtras, openaiPayloadHook} from "../../src/llm/payloadHook.ts";

const payload = {
    model: "m",
    messages: [
        {role: "system", content: "Be Perseus."},
        {role: "user", content: "Hello"},
        {role: "assistant", content: "Hail."},
        {role: "user", content: "Where to?"}
    ]
};

describe("openaiPayloadHook", () => {
    it("puts the reminder after the newest user message and the thinking prefill at the end", () => {
        const shaped = openaiPayloadHook({reminder: "[Write only Perseus's turn.]", thinkingPrefill: "I am Perseus."})(
            payload
        ) as typeof payload;

        expect(shaped.model).toBe("m");
        expect(shaped.messages).toEqual([
            {role: "system", content: "Be Perseus."},
            {role: "user", content: "Hello"},
            {role: "assistant", content: "Hail."},
            {role: "user", content: "Where to?"},
            {role: "system", content: "[Write only Perseus's turn.]"},
            {role: "assistant", content: "", reasoning_content: "I am Perseus."}
        ]);
        // The original is left as it was.
        expect(payload.messages).toHaveLength(4);
    });

    it("keeps the reminder in place when tool calls and results follow the user message", () => {
        const continued = {
            messages: [
                ...payload.messages,
                {role: "assistant", content: null, tool_calls: [{id: "1"}]},
                {role: "tool", content: "Remembered.", tool_call_id: "1"}
            ]
        };

        const shaped = openaiPayloadHook({reminder: "Reminder"})(continued) as typeof continued;

        expect(shaped.messages.map(message => message.role)).toEqual([
            "system",
            "user",
            "assistant",
            "user",
            "system",
            "assistant",
            "tool"
        ]);
    });

    it("leaves anything but a chat payload alone", () => {
        expect(openaiPayloadHook({reminder: "Reminder"})({input: []})).toBeUndefined();
        expect(openaiPayloadHook({reminder: "Reminder"})(undefined)).toBeUndefined();
    });

    it("reports whether there is anything to add", () => {
        expect(hasExtras({})).toBe(false);
        expect(hasExtras({reminder: undefined, thinkingPrefill: undefined})).toBe(false);
        expect(hasExtras({thinkingPrefill: "Hm."})).toBe(true);
    });
});
