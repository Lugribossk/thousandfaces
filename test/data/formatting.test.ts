import {describe, expect, it} from "vitest";

import {parseParagraphs, parseSpans} from "../../src/data/formatting.ts";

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

    it("runs an unclosed marker to the end, as in a reply still streaming", () => {
        expect(parseSpans('*looks up "Who')).toEqual([
            {kind: "action", text: "looks up "},
            {kind: "emphasis", text: '"Who'}
        ]);
    });

    it("accepts curly quotes", () => {
        expect(parseSpans("“Yes.” *nods*")).toEqual([
            {kind: "dialog", text: "“Yes.”"},
            {kind: "narration", text: " "},
            {kind: "action", text: "nods"}
        ]);
    });
});

describe("parseParagraphs", () => {
    it("splits into paragraphs and words, joining pieces that touch", () => {
        expect(parseParagraphs('*grins*"Hi there"\nBye')).toEqual([
            [
                [
                    {kind: "action", text: "grins"},
                    {kind: "dialog", text: '"Hi'}
                ],
                [{kind: "dialog", text: 'there"'}]
            ],
            [[{kind: "narration", text: "Bye"}]]
        ]);
    });

    it("keeps empty lines as empty paragraphs", () => {
        expect(parseParagraphs("A\n\nB")).toEqual([
            [[{kind: "narration", text: "A"}]],
            [],
            [[{kind: "narration", text: "B"}]]
        ]);
    });
});
