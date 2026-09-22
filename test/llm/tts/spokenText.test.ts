import {describe, expect, it} from "vitest";

import {splitSentences, spokenText} from "../../../src/llm/tts/spokenText.ts";

describe("spokenText", () => {
    it("drops the asterisks around actions and keeps the speech with its quotes", () => {
        expect(spokenText('*She looks up.* "You came back," she says.')).toBe(
            'She looks up. "You came back," she says.'
        );
    });

    it("leaves out asides that are out of character", () => {
        expect(spokenText("He nods. (OOC: skip ahead a day?) The road is quiet.")).toBe("He nods. The road is quiet.");
    });

    it("takes markdown back to plain text", () => {
        expect(
            spokenText("## Morning\n\nShe **runs** to the [gate](http://x) and `waits`.\n\n```\ncode\n```\nDone.")
        ).toBe("Morning\nShe runs to the gate and waits.\nDone.");
    });

    it("drops emoji but keeps bracket tags", () => {
        expect(spokenText("[laughter] You got me 😂 again.")).toBe("[laughter] You got me again.");
    });

    it("collapses the whitespace around line breaks", () => {
        expect(spokenText("One.  \n\n\n  Two.")).toBe("One.\nTwo.");
    });
});

describe("splitSentences", () => {
    it("ends a sentence at punctuation followed by whitespace, taking closing quotes along", () => {
        expect(splitSentences('"Go!" she said. He went (slowly). Then', false)).toEqual([
            '"Go!"',
            "she said.",
            "He went (slowly)."
        ]);
    });

    it("waits for whitespace after a dot while the text is still growing", () => {
        expect(splitSentences("It was 3.5 metres tall. The end.", false)).toEqual(["It was 3.5 metres tall."]);
        expect(splitSentences("It was 3.5 metres tall. The end.", true)).toEqual([
            "It was 3.5 metres tall.",
            "The end."
        ]);
    });

    it("ends a sentence at a line break even without punctuation", () => {
        expect(splitSentences("Chapter one\nShe left", false)).toEqual(["Chapter one"]);
    });

    it("keeps the earlier sentences stable as the text grows", () => {
        const earlier = splitSentences("First one. Second", false);
        const later = splitSentences("First one. Second one! Third", false);

        expect(later.slice(0, earlier.length)).toEqual(earlier);
        expect(later).toEqual(["First one.", "Second one!"]);
    });

    it("gives nothing for empty text", () => {
        expect(splitSentences("", true)).toEqual([]);
        expect(splitSentences("  \n ", true)).toEqual([]);
    });
});
