import type {Selectable} from "kysely";

import type {PromptSnippet} from "../db/schema.ts";

type Snippet = Pick<Selectable<PromptSnippet>, "id" | "content" | "position" | "sortOrder" | "defaultOn">;

/** The snippets a new conversation starts with. */
export const defaultSnippetIds = (snippets: Pick<Snippet, "id" | "defaultOn">[]): string[] =>
    snippets.filter(snippet => snippet.defaultOn === 1).map(snippet => snippet.id);

/** The texts of the snippets switched on, in their order, split by where they go in the prompt. */
export const snippetTexts = (snippets: Snippet[], enabledIds: string[]): {system: string[]; end: string[]} => {
    const enabled = new Set(enabledIds);
    const on = snippets.filter(snippet => enabled.has(snippet.id)).sort((a, b) => a.sortOrder - b.sortOrder);
    return {
        system: on.filter(snippet => snippet.position === "system").map(snippet => snippet.content),
        end: on.filter(snippet => snippet.position === "end").map(snippet => snippet.content)
    };
};
