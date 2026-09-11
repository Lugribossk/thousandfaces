import {describe, expect, it} from "vitest";

import {defaultSnippetIds, snippetTexts} from "../../src/prompt/snippets.ts";

const snippet = (
    id: string,
    content: string,
    extra: {position?: "system" | "end"; sortOrder?: number; on?: boolean} = {}
) => ({
    id,
    content,
    position: extra.position ?? ("system" as const),
    sortOrder: extra.sortOrder ?? 0,
    defaultOn: extra.on ? (1 as const) : (0 as const)
});

describe("snippets", () => {
    const all = [
        snippet("echo", "No echo.", {sortOrder: 1, on: true}),
        snippet("repeat", "No repeats.", {sortOrder: 0, on: true}),
        snippet("pov", "Third person.", {sortOrder: 2}),
        snippet("reminder", "[Stay.]", {sortOrder: 3, position: "end"})
    ];

    it("starts with the snippets marked as defaults", () => {
        expect(defaultSnippetIds(all)).toEqual(["echo", "repeat"]);
    });

    it("splits the enabled texts by position in sort order", () => {
        expect(snippetTexts(all, ["echo", "repeat", "reminder", "missing"])).toEqual({
            system: ["No repeats.", "No echo."],
            end: ["[Stay.]"]
        });
    });
});
