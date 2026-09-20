import type {PromptExtras} from "../prompt/conversationPrompt.ts";

/** The parts of an OpenAI chat completions request body the hook touches. */
type ChatMessage = {role: string; content?: unknown; reasoning_content?: string};
type ChatPayload = {messages: ChatMessage[]};

const isChatPayload = (payload: unknown): payload is ChatPayload =>
    typeof payload === "object" && payload !== null && Array.isArray((payload as {messages?: unknown}).messages);

/** What the servers that continue a partial thinking block take: the text with the content field present but empty. */
const thinkingPrefillMessage = (thinking: string): ChatMessage => ({
    role: "assistant",
    content: "",
    reasoning_content: thinking
});

/**
 * pi-ai's onPayload hook for an openai-completions request, adding what its Context cannot express: the reminder as a
 * system message right after the newest user message, and the beginning of the model's thinking as an open assistant
 * message at the end, which the server then continues. Leaves anything but a chat payload alone.
 */
export const openaiPayloadHook =
    ({reminder, thinkingPrefill}: PromptExtras) =>
    (payload: unknown): unknown => {
        if (!isChatPayload(payload)) {
            return undefined;
        }
        const messages = [...payload.messages];
        if (reminder) {
            // After the newest user message rather than at the end, so a tool continuation keeps it in the same place.
            const lastUser = messages.findLastIndex(message => message.role === "user");
            messages.splice(lastUser === -1 ? messages.length : lastUser + 1, 0, {role: "system", content: reminder});
        }
        if (thinkingPrefill) {
            messages.push(thinkingPrefillMessage(thinkingPrefill));
        }
        return {...payload, messages};
    };

/** Whether the hook would change anything, so requests without extras are sent untouched. */
export const hasExtras = ({reminder, thinkingPrefill}: PromptExtras): boolean =>
    reminder !== undefined || thinkingPrefill !== undefined;
