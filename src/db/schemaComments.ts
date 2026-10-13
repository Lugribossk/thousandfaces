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
    "character.creatorNotes":
        "What the creator of a character card wrote about it, from the card's creator_notes, e.g. which model it suits. Only for the user, never sent to the model.",
    "character.card":
        "The character card this was imported from, verbatim, so fields the app does not use survive a later export. Null for characters made in the app.",
    "character.voiceMode":
        "How the character's replies are read aloud when a text-to-speech connection is active: 'none' for the connection's default voice, 'description' for the voice_instructions, 'sample' for the clip in voice_sample. The other two settings are kept when the mode changes.",
    "character.voiceInstructions":
        "Comma-separated attributes of a designed voice, from the fixed vocabulary OmniVoice takes, e.g. 'female, elderly, low pitch'. See voiceDesign.ts.",
    voiceSample:
        "A clip of the voice a character's replies are read in, for text-to-speech servers that clone a voice from a reference. One per character, in its own table so the clip is not read with the character row. Kept when the character's voice mode changes.",
    "voiceSample.name": "The file the clip came from, for showing which clip is in use.",
    "voiceSample.data":
        "The clip as 16-bit mono WAV, converted from whatever the user picked since that is what the servers take. Sent with every request, so it is a few seconds long.",
    "voiceSample.transcript":
        "What is said in the clip, word for word. Drafted by the server's transcription model and corrected by the user; the clone degrades when it is off.",
    characterImage:
        "Extra images of a character, such as expressions or places, that the model can show in a reply with the show_image tool. The tool is only offered when the character has some.",
    "characterImage.keyword":
        "What the model picks the image by, e.g. 'smiling' or 'the harbor'. Shown to the model as the tool's choices.",
    greeting:
        "An opening message of a character. One is picked when a conversation starts and becomes its first message; a character without any has the user speak first. Rewritten as a whole when the character is edited, nothing refers to a greeting by id.",
    "greeting.position": "The order the greetings are offered in, from 0. The card's first_mes is position 0.",
    "greeting.imageId":
        "A picture of the scene, shown with the message the greeting becomes like an image the model showed. Comes from an image link cards embed at the top of the greeting text, downloaded once on import; the link itself is taken out of the content.",
    "greeting.imageAlt": "The link's alt text, describing the picture. Kept so an export can write the link back.",
    "greeting.imageUrl":
        "Where the image was downloaded from, so an export can write the link back. Null when the greeting never had one.",
    persona:
        "Who the user plays. The name resolves the {{user}} macro wherever it is shown or sent, and the description is copied into the prompt of each new conversation. A database always has at least one; the app blocks deleting the last.",
    "persona.description":
        "Who the user is, for the model. Goes into the system prompt of each new conversation and is left out when empty.",
    lorebook:
        "A set of lore entries, SillyTavern's World Info: background facts injected into the prompt when the recent messages mention their keywords. Linked to characters through character_lorebook, and can be shared between them or belong to none.",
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
    "conversation.reminderPrompt":
        "Sent after the newest user message of every reply, as the last thing the model reads, for rules that fade at the top of a long prompt: as a system message of its own on servers whose chat template takes one there, appended to the user message elsewhere. Composed from the prompt snippets placed at the end; empty for none.",
    "conversation.thinkingPrefill":
        "How the model's thinking is made to begin, on servers that continue a partial thinking block, i.e. llama.cpp with thinking on. Ignored elsewhere. Copied from the model profile; empty for none.",
    "conversation.language":
        "The language the replies are written in, as typed by the user: a BCP 47 code like 'fr' or written out. Also steers the summary and title of the conversation. Empty for English, which adds nothing to the prompt since models fall into it on their own.",
    "conversation.readAloud":
        "Whether new replies are read aloud as they stream in, with the active text-to-speech connection. Starts as on when the character has a voice set, and is switched in the conversation's header.",
    "conversation.temperature": "Sampling temperature, null for the provider's default.",
    "conversation.samplingParams":
        "JSON object of extra sampling parameters passed through to OpenAI-compatible servers, e.g. top_k.",
    "conversation.activeLeafId":
        "The message at the end of the branch being shown. Its chain of parents is the visible conversation, and its siblings along the way are the alternatives that were swiped away.",
    connection:
        "An LLM or text-to-speech endpoint plus the credentials and model to use with it. Which columns matter depends on the provider.",
    "connection.type":
        "'text' for a language model that writes the replies, 'tts' for a text-to-speech server that reads them aloud. One of each can be active.",
    "connection.voice":
        "The voice name for text-to-speech providers that pick one by name, like OpenAI's speech API. Null for providers where the character's voice settings decide.",
    "connection.apiKey":
        "The API key, marked with how it is stored: 'enc:' and base64 when the OS key store encrypted it, 'raw:' and the key itself when the machine has no key store to use. See apiKeys.ts.",
    "connection.baseUrl": "The server URL without the /v1 API path.",
    "connection.model": "Null means whatever the server has loaded, for providers that can tell us.",
    "connection.thinking":
        "Whether to ask the model to think before replying, for providers that support turning it on and off. On by default since local models call tools far more reliably when thinking.",
    "connection.vision":
        "Whether the model can see images, for providers that cannot tell us. Images attached to messages are only sent when it can.",
    "connection.managed":
        "Who runs the server: null when the user starts it themselves, 'installed' when the app starts the llama.cpp it installed in its data folder, 'external' when it starts one the user installed at server_path. The app runs it while the connection is active.",
    "connection.modelTier":
        "For a server the app starts, the id of the model tier in llamacppSetup.ts that it serves, which decides the model and its arguments.",
    "connection.serverPath":
        "For an 'external' server, the llama-server or llama executable to start. Main only starts one it found on the machine or the user picked in its file dialog.",
    modelProfile:
        "Defaults for a family of models, picked by matching the pattern against the model id when a conversation starts.",
    "modelProfile.pattern":
        'Case-insensitive glob over the model id, e.g. "gemma-4*". The longest matching pattern wins.',
    "modelProfile.roleplayPrompt": "The roleplay framing copied into the system prompt of each new conversation.",
    "modelProfile.immersionPrompt":
        "Keeps the model inside the story and willing. Appended last to the system prompt of each new conversation and reused by the character and scenario creators, since those ask for content models tend to hedge on.",
    "modelProfile.thinkingPrefill":
        "How the model's thinking is made to begin in each new conversation, for steering what it reasons about. Only takes effect on servers that continue a partial thinking block, i.e. llama.cpp with thinking on. Empty for none.",
    promptSnippet:
        "An optional addition to the system prompt that patches one failure of the model, offered as a switch when a conversation starts. The text of those switched on is frozen into the conversation, so the rows are only read at that point.",
    "promptSnippet.why": "What switching the snippet on does to the replies, shown beside the switch.",
    "promptSnippet.exclusiveGroup":
        "Snippets sharing a group are alternatives of which at most one is on, e.g. the points of view. Null for an independent switch.",
    "promptSnippet.position":
        "Where the text goes: 'system' after the roleplay prompt, or 'end' under the newest user message as the conversation's reminder prompt.",
    "promptSnippet.sortOrder": "The order the snippets are offered and composed in.",
    "promptSnippet.defaultOn": "Whether a new conversation starts with the snippet switched on.",
    setting: "Global settings as a single row with id 1, so each setting is a typed column.",
    "setting.activeConnectionId": "The text connection that generates the replies.",
    "setting.activeTtsConnectionId": "The text-to-speech connection that reads replies aloud. Null for no speech.",
    "setting.volume":
        "Playback volume for speech from 0 to 1.5. Above 1 the player boosts the sound and limits the peaks so it does not distort.",
    "setting.themeId":
        "The UI theme in use. Null on a fresh database until the first start picks one for the system's light or dark preference; null otherwise falls back to the oldest theme.",
    "setting.language":
        "The UI language as the code of a file in src/locales, e.g. 'en'. The first start replaces the default with the system language if it is supported.",
    "setting.logLevel":
        "How much of what the app logs goes into the log file: 'off', 'error', 'warning', 'info', 'debug' or 'trace'. Applied when the app starts and when the setting changes.",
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
        "The reply that saved the memory, or for a recap of a conversation the newest message it covers, which may be the user's. It only applies while that message is on the active branch of its conversation, so swiping it away or regenerating it drops the memory again. Null for memories added by hand, which always apply.",
    "memory.content": "The fact itself, in the model's words. May contain the {{char}} and {{user}} macros.",
    summary:
        "The story so far, standing in for the older messages of a conversation once they no longer fit the model's context. The messages stay in the database and on screen; only the prompt sends the summary and the messages after its anchor.",
    "summary.anchorMessageId":
        "The last message the summary covers. The summary applies only while that message is on the active branch, and the prompt then starts after it; the one with the deepest anchor on the branch wins. Swiping to a branch above the anchor sends the messages in full again.",
    "summary.content":
        "The summary as the model gets it, written by the model and edited by the user. May contain the {{char}} and {{user}} macros.",
    tokenCalibration:
        "How many characters of prompt text make one token for a model, learned from the prompt sizes providers report, so the context estimates fit the model's tokenizer instead of a fixed guess. One row per model id.",
    "tokenCalibration.charsPerToken": "A running average over the reported replies.",
    "tokenCalibration.samples": "How many replies went into the average."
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

export const addComments = (source: string): string => {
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
