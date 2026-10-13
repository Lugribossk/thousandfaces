import type {Context, ImageContent, Message, TextContent, ThinkingContent, ToolCall} from "@earendil-works/pi-ai";

import type {PromptExtras} from "../prompt/conversationPrompt.ts";

type Block = TextContent | ThinkingContent | ToolCall | ImageContent;

/**
 * The complete prompt as readable text for the prompt log, with image data replaced by its size. The extras the payload
 * hook adds are listed after the messages, since they are placed only once the request body exists.
 */
export const describeContext = (context: Context, extras: PromptExtras = {}): string => {
    const parts: string[] = [];
    if (context.systemPrompt) {
        parts.push(`--- system\n${context.systemPrompt}`);
    }
    parts.push(...context.messages.map(describeMessage));
    if (extras.reminder) {
        parts.push(`--- system, after the newest user message\n${extras.reminder}`);
    }
    if (extras.thinkingPrefill) {
        parts.push(`--- thinking prefill\n${extras.thinkingPrefill}`);
    }
    if (context.tools && context.tools.length > 0) {
        parts.push(`--- tools\n${context.tools.map(tool => tool.name).join(", ")}`);
    }
    return parts.join("\n\n");
};

const describeMessage = (message: Message): string => {
    switch (message.role) {
        case "system":
            return `--- system\n${typeof message.content === "string" ? message.content : message.content.map(describeBlock).join("\n")}`;
        case "user":
            return `--- user\n${typeof message.content === "string" ? message.content : message.content.map(describeBlock).join("\n")}`;
        case "assistant":
            return `--- assistant\n${message.content.map(describeBlock).join("\n")}`;
        case "toolResult":
            return `--- tool result from ${message.toolName}${message.isError ? " (error)" : ""}\n${message.content.map(describeBlock).join("\n")}`;
    }
};

const describeBlock = (block: Block): string => {
    switch (block.type) {
        case "text":
            return block.text;
        case "thinking":
            return `[thinking]\n${block.thinking}`;
        case "toolCall":
            return `[call ${block.name} ${JSON.stringify(block.arguments)}]`;
        case "image":
            return describeImage(block);
    }
};

// Base64 is 4 characters per 3 bytes.
const describeImage = (image: ImageContent): string =>
    `[image ${image.mimeType}, ${Math.round((image.data.length * 3) / 4 / 1024)} kB]`;
