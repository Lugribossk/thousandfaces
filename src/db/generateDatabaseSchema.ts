import {execSync} from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import {generate, SqliteDialect} from "kysely-codegen";

import {createDatabase, migrateDatabase} from "./Database.ts";
import {openSqlite} from "./SqliteHandle.ts";
import {jsonColumnImports, jsonColumns} from "./jsonColumns.ts";

/**
 * Documentation for tables and columns, added to the generated types as JSDoc so it shows up in the IDE wherever they are
 * used. SQLite has no comments of its own. Keys are the camelCase table name, optionally followed by a column.
 */
const comments: Record<string, string> = {
    character:
        "Who the model plays. Text fields may contain the {{char}} and {{user}} macros, which stay literal in the database and are resolved when sending and showing.",
    "character.subtitle":
        "A tagline or scenario name shown under the name, e.g. 'Slayer of Medusa'. Cards in the wild put it in the name after a separator, which import splits off; export joins it back with ' | '. Never sent to the model.",
    "character.prompt": "Describes the character to the model. Goes into the system prompt of each new conversation.",
    "character.scenario":
        "The situation the conversation starts in. Kept apart from the prompt since it is the part to vary per conversation.",
    "character.examples":
        "Example dialogue showing how the character speaks, in the character card's <START> delimited format.",
    "character.greetings":
        "Opening messages as a JSON array. One is picked when a conversation starts; empty means the user speaks first.",
    "character.card":
        "The character card this was imported from, verbatim, so fields the app does not use survive a later export. Null for characters made in the app.",
    characterImage:
        "Extra images of a character, such as expressions or places, that the model can show in a reply with the show_image tool. The tool is only offered when the character has some.",
    "characterImage.keyword":
        "What the model picks the image by, e.g. 'smiling' or 'the harbor'. Shown to the model as the tool's choices.",
    persona:
        "Who the user plays. The name resolves the {{user}} macro wherever it is shown or sent, and the description is copied into the prompt of each new conversation. A database always has at least one; the app blocks deleting the last.",
    "persona.description":
        "Who the user is, for the model. Goes into the system prompt of each new conversation and is left out when empty.",
    lorebook:
        "A set of lore entries, SillyTavern's World Info: background facts injected into the prompt when the recent messages mention their keywords. Linked to characters through character_lorebook; there is no standalone UI for books yet.",
    "lorebook.raw":
        "The book-level fields of the imported book that the app does not use, verbatim, so an export keeps them. Null for books made in the app.",
    loreEntry: "One fact of a lorebook. Content may contain the {{char}} and {{user}} macros.",
    "loreEntry.keys":
        "JSON array of the keywords that activate the entry when one appears in the recent messages, or regexes when use_regex is set.",
    "loreEntry.secondaryKeys":
        "JSON array of keywords that further narrow the activation together with selective_logic. Ignored when empty.",
    "loreEntry.selectiveLogic":
        "How the secondary keys apply once a key matched: and_any (any of them present), and_all (all present), not_any (none present) or not_all (not all present).",
    "loreEntry.comment": "A title for the entry, for the editor only.",
    "loreEntry.constant": "Always active, without a keyword match.",
    "loreEntry.order":
        "Higher goes later in the lore part, closer to the chat, and survives the token budget over lower ones. 100 by default like SillyTavern.",
    "loreEntry.raw":
        "The imported entry's fields the app does not honor, like position, probability and timers, verbatim, so an export keeps them. Null for entries made in the app.",
    characterLorebook: "Links a lorebook to a character, whose conversations then scan the book's entries.",
    conversation:
        "Everything that steers a conversation is copied into it when it starts and frozen from then on, so the rest of the schema is only read at that point.",
    "conversation.prompt":
        "The main body of the system prompt as sent to the model: the model profile's roleplay prompt plus the character prompt, persona description, scenario and examples.",
    "conversation.personaId":
        "Whose name resolves {{user}} in this conversation. Only the name is read live, the description is frozen into the prompt. Null, after the persona was deleted, shows as User.",
    "conversation.immersionPrompt":
        "Keeps the model inside the story and cooperative. Kept apart from the prompt so it can go last in the system prompt, after memories and images.",
    "conversation.temperature": "Sampling temperature, null for the provider's default.",
    "conversation.samplingParams":
        "JSON object of extra sampling parameters passed through to OpenAI-compatible servers, e.g. top_k.",
    "conversation.activeLeafId":
        "The message at the end of the branch being shown. Its chain of parents is the visible conversation, and its siblings along the way are the alternatives that were swiped away.",
    connection:
        "An LLM endpoint plus the credentials and model to use with it. Which columns matter depends on the provider.",
    "connection.baseUrl": "The server URL without the /v1 API path.",
    "connection.model": "Null means whatever the server has loaded, for providers that can tell us.",
    "connection.thinking":
        "Whether to ask the model to think before replying, for providers that support turning it on and off. On by default since local models call tools far more reliably when thinking.",
    "connection.vision":
        "Whether the model can see images, for providers that cannot tell us. Images attached to messages are only sent when it can.",
    modelProfile:
        "Defaults for a family of models, picked by matching the pattern against the model id when a conversation starts.",
    "modelProfile.pattern":
        'Case-insensitive glob over the model id, e.g. "gemma-4*". The longest matching pattern wins.',
    "modelProfile.roleplayPrompt": "The roleplay framing copied into the system prompt of each new conversation.",
    "modelProfile.immersionPrompt":
        "Keeps the model inside the story and willing. Appended last to the system prompt of each new conversation and reused by the character and scenario creators, since those ask for content models tend to hedge on.",
    setting: "Global settings as a single row with id 1, so each setting is a typed column.",
    "setting.themeId":
        "The UI theme in use. Null on a fresh database until the first start picks one for the system's light or dark preference; null otherwise falls back to the oldest theme.",
    theme: "A UI theme: the colors and font as a JSON definition, see themeDefinition.ts. JSON rather than columns since the shape follows Mui's palette and is only ever read whole; the app ships four and more are imported from JSON files.",
    "theme.builtin": "Whether the theme came with the app, which cannot be deleted or replaced by an import.",
    "message.parentId":
        "The message this one replies to. The chain of parents is the conversation as the model sees it.",
    "message.thinking": "The model's reasoning before the reply, when the provider returns it separately.",
    "message.error": "Set when generation failed or was stopped. A reply can have both partial content and an error.",
    "message.connectionId": "The connection that generated the reply.",
    "message.model": "The model the connection reported using for the reply.",
    "message.promptTokens":
        "How many tokens the whole prompt for the reply took, i.e. the system prompt and the chain of parents, as reported by the provider. Null when it did not say.",
    "message.completionTokens":
        "How many tokens the reply itself took, thinking included, as reported by the provider.",
    "message.attachmentImageId": "An image the user attached to the message, sent to the model along with the text.",
    "message.shownImageId":
        "One of the character's images that the model chose to show with the reply through the show_image tool.",
    "message.completedAt": "Null while the reply is still being generated.",
    memory: "Facts the character has picked up from conversations, to be recalled later. Put into the system prompt of every reply of the character where they apply, appended to the conversation's frozen prompt.",
    "memory.sourceMessageId":
        "The reply that saved the memory. It only applies while that reply is on the active branch of its conversation, so swiping it away or regenerating it drops the memory again. Null for memories added by hand, which always apply.",
    "memory.content": "The fact itself, in the model's words. May contain the {{char}} and {{user}} macros."
};

const maxLineLength = 120;

/** Wraps the comment into a JSDoc block at the given indentation, keeping within the project's line length. */
const toJsDoc = (comment: string, indent: string): string[] => {
    const words = comment.split(" ");
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
        if (line !== "" && `${indent} * ${line} ${word}`.length > maxLineLength) {
            lines.push(line);
            line = word;
        } else {
            line = line === "" ? word : `${line} ${word}`;
        }
    }
    lines.push(line);
    if (lines.length === 1 && `${indent}/** ${lines[0]} */`.length <= maxLineLength) {
        return [`${indent}/** ${lines[0]} */`];
    }
    return [`${indent}/**`, ...lines.map(l => `${indent} * ${l}`), `${indent} */`];
};

const addComments = (source: string): string => {
    const lines = source.split("\n");
    for (const [key, comment] of Object.entries(comments)) {
        const [table = "", column] = key.split(".");
        const typeName = table.charAt(0).toUpperCase() + table.slice(1);
        const typeLine = lines.findIndex(line => line.startsWith(`export type ${typeName} = {`));
        if (typeLine === -1) {
            throw new Error(`No generated type for table "${table}" to comment.`);
        }
        let target = typeLine;
        if (column) {
            target = lines.findIndex((line, index) => index > typeLine && line.trimStart().startsWith(`${column}:`));
            const typeEnd = lines.findIndex((line, index) => index > typeLine && line.startsWith("};"));
            if (target === -1 || target > typeEnd) {
                throw new Error(`No generated column "${key}" to comment.`);
            }
        }
        const indent = lines[target]!.match(/^\s*/)![0];
        lines.splice(target, 0, ...toJsDoc(comment, indent));
    }
    return lines.join("\n");
};

const snakeCase = (name: string): string => name.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);

/** JSON columns are selected as their parsed type but still written as the JSON string. */
const jsonColumnOverrides = Object.fromEntries(
    Object.entries(jsonColumns).flatMap(([table, columns]) =>
        Object.entries(columns).map(([column, type]) => {
            const written = type.endsWith("| null") ? "string | null" : "string";
            return [`${snakeCase(table)}.${snakeCase(column)}`, `ColumnType<${type}, ${written}, ${written}>`];
        })
    )
);

const db = createDatabase(openSqlite(":memory:"));
await migrateDatabase(db);

const outFile = path.join(import.meta.dirname, "schema.ts");

await generate({
    camelCase: true,
    db: db.query,
    dialect: new SqliteDialect(),
    outFile: outFile,
    overrides: {
        columns: {
            // Override keys use the database column names, unlike the comments above.
            "message.role": "'assistant' | 'user'",
            // SQLite has no boolean type; strict tables store them as 0/1 integers.
            "connection.thinking": "Generated<0 | 1>",
            "connection.vision": "Generated<0 | 1>",
            "theme.builtin": "Generated<0 | 1>",
            "lore_entry.constant": "Generated<0 | 1>",
            "lore_entry.enabled": "Generated<0 | 1>",
            "lore_entry.use_regex": "Generated<0 | 1>",
            "lore_entry.selective_logic": "Generated<'and_any' | 'and_all' | 'not_any' | 'not_all'>",
            // node:sqlite reads blobs as Uint8Array.
            "image.data": "Uint8Array",
            ...jsonColumnOverrides
        }
    }
});

execSync(`npx --no-install oxlint --fix "${outFile}"`, {stdio: "inherit"});
execSync(`npx --no-install oxfmt --write "${outFile}"`, {stdio: "inherit"});
// After formatting so the lines the comments attach to have their final shape.
const addImports = (source: string): string =>
    source.replace(
        'import type {ColumnType} from "kysely";',
        ['import type {ColumnType} from "kysely";', "", ...jsonColumnImports].join("\n")
    );

fs.writeFileSync(outFile, addComments(addImports(fs.readFileSync(outFile, "utf8"))));
execSync(`npx --no-install oxfmt --write "${outFile}"`, {stdio: "inherit"});
