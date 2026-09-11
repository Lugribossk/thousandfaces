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
