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
