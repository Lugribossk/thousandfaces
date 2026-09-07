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

/** Punctuation a continuation can start with that attaches to the word before it, so no space goes in between. */
const attaching = /^[,.;:!?)\]}'"*]/;

/**
 * Appends the continuation to the reply so far. The model usually starts with a new word or sentence, which gets a
 * space, unless the reply already ends in whitespace or the continuation starts with punctuation or its own paragraph
 * break. Leading spaces on the continuation are dropped since the join decides the spacing.
 */
export const joinContinuation = (content: string, continuation: string): string => {
    const addition = continuation.replace(/^[ \t]+/, "");
    if (content === "" || addition === "") {
        return content + addition;
    }
    if (addition.startsWith("\n")) {
        return content.trimEnd() + addition;
    }
    if (/\s$/.test(content) || attaching.test(addition)) {
        return content + addition;
    }
    return `${content} ${addition}`;
};
