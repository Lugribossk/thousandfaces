/**
 * The roleplay conventions in message text: speech is quoted and actions are wrapped in asterisks, which mean emphasis
 * when they appear inside speech instead. Everything else is narration.
 */
export type SpanKind = "narration" | "dialog" | "action" | "emphasis";

export type Span = {kind: SpanKind; text: string};

/**
 * Splits the text into styled spans. The quotes stay as part of the speech since they are punctuation, while the
 * asterisks are markup and are dropped. A marker without a closing partner runs to the end of the text, which is what a
 * reply looks like while it is still streaming in.
 */
export const parseSpans = (text: string): Span[] => {
    const spans: Span[] = [];
    let inDialog = false;
    let inAsterisks = false;
    let start = 0;
    const kind = (): SpanKind => {
        if (inDialog) {
            return inAsterisks ? "emphasis" : "dialog";
        }
        return inAsterisks ? "action" : "narration";
    };
    const flush = (end: number) => {
        if (end > start) {
            spans.push({kind: kind(), text: text.slice(start, end)});
        }
    };

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (char === "*") {
            flush(i);
            inAsterisks = !inAsterisks;
            start = i + 1;
        } else if (char === '"' || char === "“" || char === "”") {
            // Opening quotes belong to the speech, closing quotes too, so the boundary moves around them.
            if (inDialog) {
                flush(i + 1);
                inDialog = false;
                start = i + 1;
            } else {
                flush(i);
                inDialog = true;
                start = i;
            }
        }
    }
    flush(text.length);
    return spans;
};

/** Backslash-escapes everything CommonMark could read as markup, so the text comes out as written. */
const escapeMarkdown = (text: string): string => text.replace(/[\\`*_{}[\]()#+\-.!|>~<]/g, "\\$&");

/**
 * Wraps the text in a code span, which is how speech gets its own color: the markdown element paints code in the theme's
 * code color, and the message theme sets that to the dialogue color with the regular font and no background. Backticks
 * inside need a longer delimiter, and a span starting or ending with one needs the padding spaces CommonMark strips.
 */
const codeSpan = (text: string): string => {
    const longestRun = Math.max(0, ...[...text.matchAll(/`+/g)].map(run => run[0].length));
    const delimiter = "`".repeat(longestRun + 1);
    const padded = text.startsWith("`") || text.endsWith("`") ? ` ${text} ` : text;
    return `${delimiter}${padded}${delimiter}`;
};

/** Emphasis markers must hug the text, so surrounding whitespace is moved outside them. */
const wrapTrimmed = (text: string, marker: string): string => {
    const [, leading = "", inner = "", trailing = ""] = text.match(/^(\s*)(.*?)(\s*)$/s) ?? [];
    return inner === "" ? text : `${leading}${marker}${escapeMarkdown(inner)}${marker}${trailing}`;
};

/**
 * Turns a message into markdown for the native markdown element: actions become italics, speech becomes code spans for
 * its color, and emphasis inside speech becomes bold since a code span cannot hold other styling. Each line is its own
 * paragraph and blank lines are dropped, since the paragraph gap already separates them.
 */
export const toMarkdown = (text: string): string =>
    text
        .split("\n")
        .filter(line => line.trim() !== "")
        .map(line =>
            parseSpans(line)
                .map(span => {
                    switch (span.kind) {
                        case "narration":
                            return escapeMarkdown(span.text);
                        case "action":
                            return wrapTrimmed(span.text, "*");
                        case "dialog":
                            return span.text.trim() === "" ? span.text : codeSpan(span.text);
                        case "emphasis":
                            return wrapTrimmed(span.text, "**");
                    }
                })
                .join("")
        )
        .join("\n\n");
