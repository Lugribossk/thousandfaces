/**
 * The roleplay conventions in message text: speech is quoted and actions are wrapped in asterisks, which mean emphasis
 * when they appear inside speech instead. Everything else is narration.
 */
export type SpanKind = "narration" | "dialog" | "action" | "emphasis";

export type Span = {kind: SpanKind; text: string};

/** A run of spans with no whitespace in between, which wraps as one unit. */
export type Word = Span[];

/** One paragraph of a message as words, so each can be laid out and styled on its own. */
export type Paragraph = Word[];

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

/** Splits the text into paragraphs of words, keeping the spans' styles on the pieces. */
export const parseParagraphs = (text: string): Paragraph[] =>
    text.split("\n").map(line => {
        const words: Word[] = [];
        let word: Word = [];
        for (const span of parseSpans(line)) {
            const pieces = span.text.split(/\s+/);
            pieces.forEach((piece, index) => {
                if (index > 0) {
                    if (word.length > 0) {
                        words.push(word);
                    }
                    word = [];
                }
                if (piece !== "") {
                    word.push({kind: span.kind, text: piece});
                }
            });
        }
        if (word.length > 0) {
            words.push(word);
        }
        return words;
    });
