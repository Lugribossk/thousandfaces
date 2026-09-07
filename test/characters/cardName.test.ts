import {describe, expect, it} from "vitest";

import {joinCardName, splitCardName} from "../../src/characters/cardName.ts";

describe("splitCardName", () => {
    it.each([
        ["Perseus | Slayer of Medusa", "Perseus", "Slayer of Medusa"],
        ["Perseus|Slayer of Medusa", "Perseus", "Slayer of Medusa"],
        ["Perseus || Slayer of Medusa", "Perseus", "Slayer of Medusa"],
        ["Perseus - Slayer of Medusa", "Perseus", "Slayer of Medusa"],
        ["Perseus — Slayer of Medusa", "Perseus", "Slayer of Medusa"],
        ["Perseus—Slayer of Medusa", "Perseus", "Slayer of Medusa"],
        ["Perseus – Slayer of Medusa", "Perseus", "Slayer of Medusa"],
        ["Perseus [Slayer of Medusa]", "Perseus", "Slayer of Medusa"],
        ["Perseus[Slayer of Medusa]", "Perseus", "Slayer of Medusa"],
        ["Perseus (Slayer of Medusa)", "Perseus", "Slayer of Medusa"],
        ["  Perseus | Slayer of Medusa  ", "Perseus", "Slayer of Medusa"]
    ])("splits %j", (cardName, name, subtitle) => {
        expect(splitCardName(cardName)).toEqual({name, subtitle});
    });

    it("splits on the first separator and keeps the rest as the subtitle", () => {
        expect(splitCardName("Perseus | Argos - the shrine")).toEqual({
            name: "Perseus",
            subtitle: "Argos - the shrine"
        });
    });

    it.each(["Mary-Jane", "Anne-Marie Dupont", "Perseus, Theseus and Ariadne", "Perseus", "[Perseus]", "(Perseus)"])(
        "leaves %j whole",
        cardName => {
            expect(splitCardName(cardName)).toEqual({name: cardName, subtitle: ""});
        }
    );
});

describe("joinCardName", () => {
    it("puts the subtitle back after a pipe and leaves a bare name alone", () => {
        expect(joinCardName("Perseus", "Slayer of Medusa")).toBe("Perseus | Slayer of Medusa");
        expect(joinCardName("Perseus", "")).toBe("Perseus");
    });
});
