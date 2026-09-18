/**
 * The roleplay conventions in message text: speech is quoted and actions are wrapped in asterisks, which mean emphasis
 * when they appear inside speech instead. Quotes inside an action are part of the action. Whole sentences in
 * parentheses are asides out of character, like "(OOC: let's skip ahead.)". Everything else is narration.
 */
export type SpanKind = "narration" | "dialog" | "action" | "emphasis" | "aside";

type Span = {kind: SpanKind; text: string};

const sentenceEnd = /[.!?…]/;

/** Whether the parenthesis at the index opens a sentence, i.e. only whitespace stands between it and a sentence end. */
const opensSentence = (text: string, index: number): boolean => {
    let j = index - 1;
    while (j >= 0 && (text[j] === " " || text[j] === "\t")) {
        j--;
    }
    return j < 0 || text[j] === "\n" || /[.!?…"”*)]/.test(text[j]!);
};

/**
 * Where the aside opened at the index ends, or undefined when it is a fragment inside a sentence like "(slowly)". A
 * whole sentence ends with punctuation inside or right after the parenthesis, or the parenthesis ends the line. An
 * unclosed one runs to the end of the text.
 */
const asideEnd = (text: string, index: number): number | undefined => {
    const close = text.indexOf(")", index);
    if (close === -1) {
        return text.length;
    }
    const inside = text.slice(index + 1, close).trimEnd();
    const after = text.slice(close + 1);
    if (sentenceEnd.test(inside.at(-1) ?? "") || sentenceEnd.test(after[0] ?? "") || /^[ \t]*(\n|$)/.test(after)) {
        return close + 1;
    }
    return undefined;
};

/**
 * Splits the text into styled spans. The quotes stay as part of the speech since they are punctuation, while the
 * asterisks are markup and are dropped. Asides keep their parentheses and are not parsed further, since the quotes and
 * asterisks inside them talk about the story rather than tell it. A marker without a closing partner runs to the end of
 * the text, which is what a reply looks like while it is still streaming in.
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
        if (char === "(" && !inDialog && !inAsterisks && opensSentence(text, i)) {
            const end = asideEnd(text, i);
            if (end !== undefined) {
                flush(i);
                spans.push({kind: "aside", text: text.slice(i, end)});
                start = end;
                i = end - 1;
            }
        } else if (char === "*") {
            flush(i);
            inAsterisks = !inAsterisks;
            start = i + 1;
        } else if ((char === '"' || char === "“" || char === "”") && (inDialog || !inAsterisks)) {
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
