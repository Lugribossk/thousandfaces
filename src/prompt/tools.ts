import type {AssistantMessage, Message as LlmMessage, ToolCall} from "@earendil-works/pi-ai";

import {getLogger} from "../app/logging.ts";
import type {Database} from "../db/Database.ts";

import {showImage, showImageToolName} from "./characterImages.ts";
import {remember, rememberTool} from "./memories.ts";
import {unknownToolResult} from "./promptTexts.ts";

const log = getLogger("prompt");

/** What a tool call comes back with, as text for the model. */
export type ToolResult = {text: string; isError: boolean};

/**
 * Carries out the tool calls in a finished reply and returns their results, in the shape the model expects when the
 * conversation continues. Unknown tools get an error result rather than failing the reply.
 */
export const runTools = (
    db: Database,
    messageId: string,
    characterId: string,
    message: AssistantMessage
): LlmMessage[] =>
    message.content
        .filter((block): block is ToolCall => block.type === "toolCall")
        .map(call => {
            const result = runTool(db, messageId, characterId, call);
            return {
                role: "toolResult",
                toolCallId: call.id,
                toolName: call.name,
                content: [{type: "text", text: result.text}],
                isError: result.isError,
                timestamp: Date.now()
            };
        });

const runTool = (db: Database, messageId: string, characterId: string, call: ToolCall): ToolResult => {
    log.debug("The model called {name} with {arguments}", {name: call.name, arguments: call.arguments});
    switch (call.name) {
        case rememberTool.name:
            return remember(db, messageId, characterId, call.arguments.content);
        case showImageToolName:
            return showImage(db, messageId, characterId, call.arguments.keyword);
        default:
            log.warn("The model called the unknown tool {name}.", {name: call.name});
            return {text: unknownToolResult(call.name), isError: true};
    }
};
