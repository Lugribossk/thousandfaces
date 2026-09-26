/**
 * Every piece of text the app itself says to the model, in one place so it can be read as a whole. Texts that come from
 * the database (the model profile prompts, the character card, the prompt snippets) are seeded in the initial migration.
 * The {{char}} and {{user}} macros are allowed here since the texts are resolved before they are sent.
 */

// --- The language of a conversation, told to the model by its English name ---

/** Models fall into English on their own, so it adds nothing to the prompt; empty stands for it. */
const isDefaultLanguage = (language: string): boolean => /^(|en|english)$/i.test(language.trim());

const englishLanguageNames = new Intl.DisplayNames(["en"], {type: "language"});

/** A BCP 47 tag like "fr", "pt-BR" or "zh-Hant", as opposed to a language written out. */
const languageTagPattern = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;

/**
 * A language as the model is told about it: a code becomes its English name, e.g. "French" for "fr", and anything
 * else, like a language written out or "Shakespearean English", is passed on as typed. Names pass through unchanged, so
 * a name that came out of this can go in again.
 */
export const languageName = (language: string): string => {
    const text = language.trim();
    if (!languageTagPattern.test(text)) {
        return text;
    }
    try {
        return englishLanguageNames.of(text) ?? text;
    } catch {
        return text;
    }
};

// --- The system prompt of a conversation, composed when it starts ---

/** The persona description as a part of the conversation prompt, or empty when there is nothing to say. */
export const personaPart = (description: string): string =>
    description.trim() === "" ? "" : `About {{user}}, whom the user plays:\n${description.trim()}`;

export const scenarioPart = (scenario: string): string =>
    scenario.trim() === "" ? "" : `Scenario: ${scenario.trim()}`;

export const examplesPart = (examples: string): string =>
    examples.trim() === "" ? "" : `Example dialogue:\n${examples.trim()}`;

/**
 * Placed right after the roleplay prompt, for any language but English.
 */
export const writeInLanguage = (language: string): string | undefined =>
    isDefaultLanguage(language) ? undefined : `Write in ${languageName(language)}.`;

/** Appends the language line to a utility's system prompt. */
export const withLanguage = (systemPrompt: string, language: string): string =>
    [systemPrompt, writeInLanguage(language)].filter(part => part !== undefined).join("\n\n");

export const withFieldsLanguage = (systemPrompt: string, language: string): string =>
    isDefaultLanguage(language) ? systemPrompt : `${systemPrompt}\n\nWrite all fields in ${languageName(language)}.`;

// --- The parts added to the system prompt per reply ---

/** The section with the lore that applies, or undefined when none does so nothing is appended. */
export const lorePrompt = (contents: string[]): string | undefined =>
    contents.length === 0 ? undefined : ["Background on the world and its people:", ...contents].join("\n\n");

/** The section listing the memories, or undefined when there are none so nothing is appended. */
export const memoriesPrompt = (contents: string[]): string | undefined =>
    contents.length === 0
        ? undefined
        : ["What {{char}} remembers from earlier:", ...contents.map(content => `- ${content}`)].join("\n");

/**
 * The section telling the model which images it has, or undefined when there are none so nothing is appended. Without
 * it Gemma 4 never touches the tool, even when asked outright to show something; the tool list alone does not register.
 */
export const imagesPrompt = (toolName: string, keywords: string[]): string | undefined =>
    keywords.length === 0
        ? undefined
        : `You have these images of yourself and your surroundings, which you can show along with a reply by calling the ${toolName} tool with the keyword: ${keywords.map(keyword => `"${keyword}"`).join(", ")}. Show one when the moment fits it, such as when asked to show something or when your expression changes.`;

/** Replaces an attachment the model cannot see, or that is too old to send as pixels. */
export const unseenAttachmentNote = "[The user attached an image here, which is not shown to you.]";

/** The section standing in for the messages a summary covers, which the sent messages continue from. */
export const summaryPart = (content: string): string =>
    `What has happened so far, before the messages below:\n${content.trim()}`;

// --- Summarizing older messages to make room in the context ---

/**
 * Asks for the summary in the shape the story needs to go on: state, not a recap of turns. Prose, since the summary is
 * read by the model playing the character, and a length cap so a chatty model does not eat the room it was making.
 */
export const summarizePrompt =
    "You summarize a roleplay conversation so it can continue with your summary standing in for the older messages. " +
    "Write in plain prose in the third person and past tense, without headings, lists or commentary. Cover, in order: " +
    "where and when the story stands now, what has happened, what each character knows, feels and wants, promises and " +
    "unresolved threads, and details that would be wrong to forget, such as names, objects, injuries, places and how " +
    "the characters address each other. Keep the story's own tone and content; do not soften or judge it. At most " +
    "about 500 words. Reply with only the summary.";

/** The user message with what to summarize. An earlier summary goes along so the new one covers the whole story. */
export const summarizeRequest = ({
    characterName,
    userName,
    previousSummary,
    transcript
}: {
    characterName: string;
    userName: string;
    previousSummary: string | undefined;
    transcript: string;
}): string =>
    [
        `The conversation is between ${characterName}, played by the model, and ${userName}, played by the user.`,
        previousSummary
            ? `Summary of the story before these messages, to be folded into the new one:\n${previousSummary}`
            : "",
        `The messages to summarize:\n\n${transcript}`,
        "Reply with only the summary."
    ]
        .filter(part => part !== "")
        .join("\n\n");

// --- Recapping a finished conversation as a memory ---

/**
 * Asks for what later conversations need, which start somewhere new: events and what changed, not the state of the
 * scene. Measured to keep the events and drop the scenery, see .claude/docs/recap-findings.md.
 */
export const recapPrompt =
    "You write down what a character will remember of a roleplay conversation that is over, for later conversations " +
    "between the same two characters. Those start somewhere new, so leave out what only mattered in the moment, such " +
    "as the weather, who sat where, what they ate or held, and what was said line by line. Keep what still matters " +
    "afterwards: what happened, how it ended, what changed between them, what each learned about the other, and " +
    "promises or unfinished business. When little happened, say so in a sentence and do not add anything. Write plain " +
    "prose in the third person and past tense, naming both characters, without headings, lists or commentary. Keep " +
    "the story's own tone and content; do not soften or judge it. At most about 100 words. Reply with only the account.";

/** The user message with the conversation, and what happened before it when a summary or an earlier round covers that. */
export const recapRequest = ({
    characterName,
    userName,
    earlier,
    transcript
}: {
    characterName: string;
    userName: string;
    earlier: string | undefined;
    transcript: string;
}): string =>
    [
        `The conversation is between ${characterName}, played by the model, and ${userName}, played by the user.`,
        earlier ? `What happened earlier in the conversation, to be included in the account:\n${earlier}` : "",
        earlier ? `The rest of the conversation:\n\n${transcript}` : `The conversation:\n\n${transcript}`,
        "Reply with only the account."
    ]
        .filter(part => part !== "")
        .join("\n\n");

// --- Tools ---

/**
 * Kept plain on purpose: stronger wording made Gemma 4 drift out of its persona without improving recall, see
 * .claude/docs/tool-call-findings.md.
 */
export const rememberToolDescription =
    "Save a fact worth remembering in later conversations, such as something the user reveals about themselves or an event that changed the relationship. Still reply in character in the same turn.";
export const rememberContentDescription = "The fact, in one or two sentences.";
export const rememberedResult = "Remembered.";
export const nothingToRememberResult = "Nothing to remember: content must be a non-empty string.";

export const showImageToolDescription =
    "Show one of your images along with your reply when it fits the moment, such as an expression or a place. Use it sparingly, at most once per reply, and still write the reply itself.";
export const showImageKeywordDescription = "Which image to show.";
export const imageShownResult = "The image is shown with your reply.";
export const noSuchImageResult = (keyword: unknown): string =>
    `There is no image with the keyword ${JSON.stringify(keyword)}.`;

export const unknownToolResult = (name: string): string => `Unknown tool "${name}".`;

// --- Instructions that end the message chain for a rewrite or continuation ---

/**
 * The final user message for continuing a reply: the conversation so far and the reply go as real messages, so only the
 * task itself is spelled out here. Models tend to wrap up and hand the turn back, so the instruction asks for the scene
 * to move rather than for a closing line.
 */
export const continueInstruction = (characterName: string): string =>
    [
        `The last message above is ${characterName}'s reply so far. It stops mid-way.`,
        "Continue it from exactly where it stops, as a direct continuation of the same message: pick up the sentence " +
            "or the paragraph, keep the same voice, tense and roleplay formatting, and move the scene forward with " +
            "something happening or being said rather than waiting for the other person.",
        "Reply with only the continuation, without repeating anything already written and without any preamble."
    ].join("\n\n");

/**
 * The final user message for rewriting a reply: the conversation so far and the current draft go as real messages, so
 * only the task itself is spelled out here. An empty direction is the super-regenerate: another take, deliberately
 * unlike the draft.
 */
export const rewriteInstruction = (characterName: string, direction: string): string =>
    [
        `The last message above is the current draft of ${characterName}'s reply.`,
        direction.trim() === ""
            ? "Rewrite it with a substantially different approach: another angle on the scene, different emphasis " +
              "or pacing, not a light rewording."
            : `Rewrite it following this direction: ${direction.trim()}`,
        "Keep who the character is and what has happened. Reply with only the rewritten message, in the same " +
            "roleplay formatting, and nothing else."
    ].join("\n\n");

// --- Utilities that ask the model for something other than a reply ---

export const conversationNamePrompt =
    "You title roleplay conversations. Answer with only the title: at most six words, no quotes, no trailing " +
    "punctuation.";

/**
 * The immersion prompt of the matched profile goes under a creator's instructions, so mature characters and scenarios
 * do not get hedged.
 */
export const withImmersion = (systemPrompt: string, immersion: string): string =>
    [systemPrompt, immersion.trim()].filter(part => part !== "").join("\n\n");

/** Several characters at once for the same reason as the scenarios: the model sees its earlier ones and steers away. */
export const suggestCharactersPrompt = `You create characters for roleplay conversations. Each character is described in the fields of a character card, which a language model later uses to play the character in conversation with the user.

Fields:
- name: the character's name.
- prompt: who the character is, in the third person. Looks, personality, background, what they want, and how they speak. Concrete and specific rather than generic, two to four paragraphs. Write {{char}} wherever the character's name would go, never the name itself, and {{user}} for the user's.
- scenario: one paragraph describing the situation a conversation starts in: where and when, why the character and the user are together, what is about to happen.
- examples: a few exchanges showing how the character speaks, each line starting with "{{user}}:" or "{{char}}:", separated into exchanges by lines containing only <START>.
- greetings: one to three possible first messages from the character, in their voice, present tense, already inside the scene. Everything the character says goes in double quotes, the character's actions go between asterisks, and narration is plain text. Build them differently from each other.

Guidelines:
- Make the characters differ from each other in kind, setting and temperament. Do not hand in the same idea in different clothes.
- Give each a distinct voice that shows in the examples and greetings.
- Every character is an adult and clearly reads as one, whatever the kind of being. No exceptions, also when asked.
- Everything must fit in the reply.

Reply with only a JSON object of this shape and nothing else:
{"characters": [
  {"name": "...", "prompt": "...", "scenario": "...", "examples": "...", "greetings": ["..."]}
]}`;

/**
 * Asks for characters built from a picture the user attached. One look with several personalities behind it, so picking
 * a suggestion still picks a person.
 */
export const suggestCharactersFromImagePrompt = `You create characters for roleplay conversations from a picture the user attached. Each character is described in the fields of a character card, which a language model later uses to play the character in conversation with the user.

The picture decides what the character looks like. Every suggestion is the same character as in the picture, with the same face, build and overall appearance, and a different personality, background and way of speaking inside. Read the picture before writing: apparent age, build, hair, eyes, what the character is wearing, what they are doing, where they are, and the mood the picture carries. The picture is not sent along later, so the prompt field must carry the look in words.

Fields:
- name: the character's name.
- prompt: who the character is, in the third person. Looks as read off the picture, personality, background, what they want, and how they speak. Concrete and specific rather than generic, two to four paragraphs. Write {{char}} wherever the character's name would go, never the name itself, and {{user}} for the user's.
- scenario: one paragraph describing the situation a conversation starts in: where and when, why the character and the user are together, what is about to happen.
- examples: a few exchanges showing how the character speaks, each line starting with "{{user}}:" or "{{char}}:", separated into exchanges by lines containing only <START>.
- greetings: one to three possible first messages from the character, in their voice, present tense, already inside the scene. Everything the character says goes in double quotes, the character's actions go between asterisks, and narration is plain text. Build them differently from each other.

Guidelines:
- Make the characters genuinely different people inside, not variations on one temperament. The look from the picture is the only thing they share.
- Give each a distinct voice that shows in the examples and greetings.
- If the person in the picture does not clearly read as an adult, write no characters. Reply with only a JSON object of this shape and nothing else: {"refuse": "one sentence saying why"}.
- Never identify, name or claim to recognise a real person. The picture is a starting point; give the character a name and a life of their own.
- Everything must fit in the reply.

Reply with only a JSON object of this shape and nothing else:
{"characters": [
  {"name": "...", "prompt": "...", "scenario": "...", "examples": "...", "greetings": ["..."]}
]}`;

export const reviseCharacterPrompt = `You change a character for roleplay conversations according to the user's instruction. The character is described in the fields of a character card: name, prompt (who the character is, in the third person, with {{char}} and {{user}} for the names), scenario (the situation a conversation starts in), examples (exchanges of "{{user}}:" and "{{char}}:" lines separated by <START> lines) and greetings (first messages from the character, speech in double quotes, actions between asterisks, narration plain).

Apply the change and leave everything the user did not mention as it is. Follow the instruction even where it contradicts the current draft, without pushback and without softening it. Where the change affects how the character speaks or the situation, update the examples and greetings to match. The one exception: the character stays an adult who clearly reads as one, whatever the instruction.

Reply with only the changed character as a JSON object of this shape and nothing else:
{"name": "...", "prompt": "...", "scenario": "...", "examples": "...", "greetings": ["..."]}`;

/**
 * Starting points drawn at random for each suggested character. An identical request gets the model's most likely
 * characters every time, and asking it to be random does not help; a concrete constraint that differs per request
 * does. Left to itself the model also writes fantasy and cyberpunk only, while most character cards are set in the
 * present day and built on a relationship to the user, so the genre draw is weighted that way.
 */
export type CharacterSeed = {
    /** Left out for characters built from a picture, which fixes where they are. */
    genre?: string;
    relationship: string;
    /** The model's favorite names come back even when ruled out by name, a required first letter moves them. */
    nameInitial: string;
};

/** Genres with their draw weights, and relationships to the user and name initials, drawn evenly. */
export const characterSeedOptions = {
    nameInitials: "ABCDEFGHIJKLMNOPRSTVWYZ".split(""),
    genres: [
        ["ordinary present-day life", 8],
        ["present-day life with something supernatural in it", 3],
        ["a fantasy world", 3],
        ["science fiction", 2],
        ["a historical period", 1],
        ["after the end of the world", 1],
        ["horror", 1],
        ["crime", 1],
        ["a fairy tale", 1],
        ["a world of superpowers", 1]
    ] as [string, number][],
    relationships: [
        "the user's new roommate",
        "a coworker",
        "the user's boss",
        "a childhood friend back in town",
        "the neighbor",
        "a stranger on a long journey",
        "the user's ex",
        "a rival",
        "a new hire the user has to train",
        "a regular where the user works",
        "the user's landlord",
        "a tutor",
        "a client",
        "a bodyguard hired for the user",
        "the user's best friend's sibling",
        "someone who owes the user money",
        "the doctor treating the user",
        "the bartender at the user's usual place",
        "a traveling companion",
        "a mentor",
        "the user's captor",
        "someone the user rescued",
        "a teammate",
        "an online friend meeting the user for the first time",
        "the shopkeeper the user visits every day",
        "the user's assigned partner",
        "a hitchhiker the user picked up",
        "the user's arranged fiancé or fiancée",
        "a servant in the user's household",
        "the user's employee",
        "the user's old teacher",
        "a fellow patient",
        "a famous person the user runs into",
        "a guest who has overstayed",
        "the user's guard or jailer",
        "a fan of the user's work",
        "the person the user is house-sitting for",
        "the user's driver",
        "a fellow new recruit",
        "someone who mistakes the user for somebody else"
    ]
};

const characterSeedText = (seed: CharacterSeed): string =>
    `${seed.genre ? `${capitalize(seed.genre)}. ` : ""}The character is ${seed.relationship}, ` +
    `with a name starting with ${seed.nameInitial}.`;

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The user message asking for characters. The wish, when given, is a requirement on all of them. The persona
 * description, when given, is who the characters are made for. The seeds, one per character, keep the batch apart from
 * the last one; the earlier names come from the same sitting.
 */
export const suggestCharactersRequest = (
    wanted: number,
    {
        wish = "",
        persona = "",
        seeds = [],
        earlierNames = []
    }: {wish?: string; persona?: string; seeds?: CharacterSeed[]; earlierNames?: string[]} = {}
): string =>
    [
        `Propose ${wanted} character${wanted === 1 ? "" : "s"}.`,
        wish.trim() === "" ? "" : `The user asks for this, and every character must deliver it: ${wish.trim()}`,
        persona.trim() === ""
            ? ""
            : `About the user the characters will talk to:\n${persona.trim()}\n\nBuild each character to fit this ` +
              "user: a reason the two are near each other and something between them that comes from who the user " +
              "is. Do not restate the user's description in the character's fields.",
        seeds.length === 0
            ? ""
            : "Starting points, one per character, so they come out different. Build on them freely. Where one " +
              "clashes with what the user asks for, the user's request wins and that part of the starting point " +
              "falls away:\n" +
              seeds.map((seed, index) => `${index + 1}. ${characterSeedText(seed)}`).join("\n"),
        earlierNames.length === 0
            ? ""
            : `These were suggested earlier. Do not reuse their names or resemble them: ${earlierNames.join(", ")}.`,
        "Reply with the JSON object only."
    ]
        .filter(part => part !== "")
        .join("\n\n");

/** The user message asking for a change to one character. Stateless: the current one goes along. */
export const reviseCharacterRequest = (current: string, instruction: string): string =>
    [
        `Current character:\n${current}`,
        `Change wanted: ${instruction.trim()}`,
        "Reply with the changed JSON object only."
    ].join("\n\n");

/**
 * Asking for all scenarios in one request is what keeps them distinct: the model sees what it already wrote. Separate
 * requests collapse onto the same most obvious scene, see .claude/docs/scenario-creator-findings.md.
 */
export const suggestScenariosPrompt = `You write opening scenarios for roleplay conversations with an established character. You are not playing the character here, you are proposing scenes for a conversation to start in.

You get the character's sheet, what is known about the user, and what the character remembers from earlier conversations. Propose scenarios that are situations rather than descriptions of the character: something is going on, there is a reason the character and the user are together right now, and the scene has somewhere to go.

Guidelines:
- Make the scenarios differ from each other in place, circumstances and what the two want from each other. Do not hand in the same idea in different clothes.
- The character stays who the sheet says they are. Only the circumstances change.
- When memories are given, let at least one scenario grow out of them.
- The opening message is spoken by the character, written the way the example dialogue is written, in the present tense, already inside the scene. It must not start with a plain hello. Write {{char}} for the character's name and {{user}} for the user's.
- In the opening message, everything the character says goes in double quotes, the character's actions go between asterisks, and narration is plain text.
- Build the opening messages differently from each other: some start with speech, some with an action or narration, some are a single line and some several. Do not give them all the same shape.
- The opening raises the tension of the scene without resolving it.
- Keep it tight: the scenario in one paragraph of three to five sentences, the opening in two to four sentences. Everything must fit in the reply.

Reply with only a JSON object of this shape and nothing else:
{"scenarios": [
  {"title": "a short name for the scene",
   "scenario": "one paragraph: where and when this is, why the two are together, what is about to happen and what is at stake",
   "opening": "the character's first message"}
]}`;

export const reviseScenarioPrompt = `You change an opening scenario for a roleplay conversation according to the user's instruction.

You get the character's sheet, the current scenario and the change the user wants. Apply the change and leave everything they did not mention as it is. Follow the instruction even where it contradicts the current draft, without pushback and without softening it.

The character stays who the sheet says they are; the circumstances are what changes. Rewrite the opening message to fit the changed scene, in the character's voice, present tense, already inside the scene, with {{char}} and {{user}} for the names. Everything the character says goes in double quotes, the character's actions go between asterisks, and narration is plain text.

Reply with only the changed scenario as a JSON object of this shape and nothing else:
{"title": "...", "scenario": "...", "opening": "..."}`;

/** What the scenario creator knows about the character, the user and their history, as the first part of its request. */
export const scenarioSheet = ({
    character,
    user,
    memories
}: {
    character: {name: string; prompt: string; scenario: string; examples: string};
    user: {name: string; description: string};
    memories: string[];
}): string => {
    const parts = [`Character: ${character.name}`];
    if (character.prompt.trim() !== "") {
        parts.push(`Description:\n${character.prompt.trim()}`);
    }
    if (character.scenario.trim() !== "") {
        parts.push(`The character's usual scenario:\n${character.scenario.trim()}`);
    }
    if (character.examples.trim() !== "") {
        parts.push(`Example dialogue:\n${character.examples.trim()}`);
    }
    if (user.description.trim() === "") {
        parts.push(`About the user, ${user.name}: nothing else is known, leave the user's role open.`);
    } else {
        parts.push(`About the user, ${user.name}:\n${user.description.trim()}`);
    }
    // Nothing is said when there are none: claiming a first meeting could contradict what the character sheet sets up.
    if (memories.length > 0) {
        parts.push(
            `What the character remembers from earlier conversations:\n${memories.map(m => `- ${m}`).join("\n")}`
        );
    }
    return parts.join("\n\n");
};

/** The user message asking for scenarios, after the sheet. The wish, when given, is a requirement on all of them. */
export const suggestScenariosRequest = (wanted: number, wish: string): string =>
    [
        `Propose ${wanted} scenario${wanted === 1 ? "" : "s"}.`,
        wish.trim() === "" ? "" : `The user asks for this, and every scenario must deliver it: ${wish.trim()}`,
        "Reply with the JSON object only."
    ]
        .filter(part => part !== "")
        .join("\n\n");

/** The user message asking for a change to one scenario, after the sheet. Stateless: the current one goes along. */
export const reviseScenarioRequest = (current: string, instruction: string): string =>
    [
        `Current scenario:\n${current}`,
        `Change wanted: ${instruction.trim()}`,
        "Reply with the changed JSON object only."
    ].join("\n\n");
