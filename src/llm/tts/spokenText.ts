import {parseSpans} from "../../ui/message/formatting.ts";

/**
 * A reply as it should be read aloud: the out-of-character asides are left out, the asterisks around actions are dropped
 * by the span parser, and the markdown a model may add is taken back to plain text, since the speech models read markup
 * as literal characters. Emoji are dropped too. Square brackets stay, as OmniVoice takes tags like [laughter] in them.
 */
export const spokenText = (content: string): string =>
    parseSpans(content)
        .filter(span => span.kind !== "aside")
        .map(span => span.text)
        .join("")
        .replace(/```[\s\S]*?(```|$)/g, " ")
        .replace(/`([^`\n]*)`/g, "$1")
        .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
        .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/\*\*|__|~~/g, "")
        .replace(/\p{Extended_Pictographic}️?|‍/gu, "")
        .replace(/[ \t]+/g, " ")
        .replace(/ ?\n ?/g, "\n")
        .replace(/\n{2,}/g, "\n")
        .trim();

/**
 * A sentence ends at terminal punctuation, taking any closing quotes or brackets with it, when whitespace follows, so a
 * dot the model is still typing after does not split early; a line break ends one too, for lines without punctuation.
 */
const sentenceBoundary = /[.!?…]+["”’')\]]*(?=\s)|\n/g;

/**
 * The complete sentences at the start of the text, in order. While the text is still growing, what follows the last
 * boundary is left out; once it is final, the rest is a sentence too. Earlier sentences never change as the text grows,
 * so a caller can keep count of how many it has handled.
 */
export const splitSentences = (text: string, final: boolean): string[] => {
    const sentences: string[] = [];
    let start = 0;
    const push = (end: number) => {
        const sentence = text.slice(start, end).trim();
        if (sentence !== "") {
            sentences.push(sentence);
        }
        start = end;
    };
    for (const match of text.matchAll(sentenceBoundary)) {
        push(match.index + match[0].length);
    }
    if (final) {
        push(text.length);
    }
    return sentences;
};
