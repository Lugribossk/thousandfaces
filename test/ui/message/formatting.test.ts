import {describe, expect, it} from "vitest";

import {parseSpans} from "../../../src/ui/message/formatting.ts";

describe("parseSpans", () => {
    it("keeps plain text as narration", () => {
        expect(parseSpans("She waited.")).toEqual([{kind: "narration", text: "She waited."}]);
    });

    it("splits speech from narration, keeping the quotes with the speech", () => {
        expect(parseSpans('She smiled. "Come in," she said.')).toEqual([
            {kind: "narration", text: "She smiled. "},
            {kind: "dialog", text: '"Come in,"'},
            {kind: "narration", text: " she said."}
        ]);
    });

    it("turns asterisks into actions and drops the markers", () => {
        expect(parseSpans('*grins* "Hello."')).toEqual([
            {kind: "action", text: "grins"},
            {kind: "narration", text: " "},
            {kind: "dialog", text: '"Hello."'}
        ]);
    });

    it("reads asterisks inside speech as emphasis", () => {
        expect(parseSpans('"I *told* you."')).toEqual([
            {kind: "dialog", text: '"I '},
            {kind: "emphasis", text: "told"},
            {kind: "dialog", text: ' you."'}
        ]);
    });

    it("keeps quotes inside an action as part of the action", () => {
        expect(parseSpans('*He whispers "wait" and turns.* "Go."')).toEqual([
            {kind: "action", text: 'He whispers "wait" and turns.'},
            {kind: "narration", text: " "},
            {kind: "dialog", text: '"Go."'}
        ]);
    });

    it("runs an unclosed marker to the end, as in a reply still streaming", () => {
        expect(parseSpans('*looks up "Who')).toEqual([{kind: "action", text: 'looks up "Who'}]);
        expect(parseSpans('"I *told')).toEqual([
            {kind: "dialog", text: '"I '},
            {kind: "emphasis", text: "told"}
        ]);
    });

    it("sets whole sentences in parentheses apart as asides, with the parentheses", () => {
        expect(parseSpans('(OOC: let\'s skip to the morning.) *She wakes.* "Well?"')).toEqual([
            {kind: "aside", text: "(OOC: let's skip to the morning.)"},
            {kind: "narration", text: " "},
            {kind: "action", text: "She wakes."},
            {kind: "narration", text: " "},
            {kind: "dialog", text: '"Well?"'}
        ]);
        expect(parseSpans("He nods.\n\n(That works for me)")).toEqual([
            {kind: "narration", text: "He nods.\n\n"},
            {kind: "aside", text: "(That works for me)"}
        ]);
        expect(parseSpans('"Fine." (I can go darker if you like).')).toEqual([
            {kind: "dialog", text: '"Fine."'},
            {kind: "narration", text: " "},
            {kind: "aside", text: "(I can go darker if you like)"},
            {kind: "narration", text: "."}
        ]);
    });

    it("leaves parenthesized fragments inside sentences alone", () => {
        expect(parseSpans("He walked (slowly) away. (Or so) he claimed.")).toEqual([
            {kind: "narration", text: "He walked (slowly) away. (Or so) he claimed."}
        ]);
        expect(parseSpans('"I (really) mean it."')).toEqual([{kind: "dialog", text: '"I (really) mean it."'}]);
    });

    it("runs an unclosed aside to the end", () => {
        expect(parseSpans("(OOC: could we")).toEqual([{kind: "aside", text: "(OOC: could we"}]);
    });

    it("accepts curly quotes", () => {
        expect(parseSpans("“Yes.” *nods*")).toEqual([
            {kind: "dialog", text: "“Yes.”"},
            {kind: "narration", text: " "},
            {kind: "action", text: "nods"}
        ]);
    });
});
