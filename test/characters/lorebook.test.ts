import {beforeEach, describe, expect, it} from "vitest";

import {characterBookFromDb, importLorebook, parseLorebook} from "../../src/characters/lorebook.ts";
import type {Database} from "../../src/db/Database.ts";
import {createTestDatabase} from "../support/utils.tsx";

const cardBook = {
    name: "The Argolid",
    description: "Places and people around Argos.",
    scan_depth: 3,
    extensions: {someapp: true},
    entries: [
        {
            id: 0,
            keys: ["Gorgon", "Medusa"],
            secondary_keys: ["shield"],
            comment: "Medusa",
            content: "Her gaze turns the living to stone.",
            constant: false,
            selective: true,
            insertion_order: 120,
            enabled: true,
            position: "after_char",
            use_regex: false,
            extensions: {selectiveLogic: 3, probability: 50}
        },
        {id: 1, keys: [], content: "Argos is ruled by Acrisius.", constant: true, enabled: false, insertion_order: 10}
    ]
};

const fileBook = {
    entries: {
        "0": {
            uid: 0,
            key: ["/gorg\\w+/i", "/medusa/"],
            keysecondary: [],
            comment: "Medusa",
            content: "Stone gaze.",
            constant: false,
            selectiveLogic: 2,
            order: 100,
            disable: true,
            position: 4,
            depth: 2
        }
    },
    originalData: {name: "Old"}
};

describe("parseLorebook", () => {
    it("reads a card's character_book", () => {
        const book = parseLorebook(cardBook);

        expect(book).toMatchObject({
            name: "The Argolid",
            description: "Places and people around Argos.",
            raw: {scan_depth: 3, extensions: {someapp: true}}
        });
        expect(book.entries[0]).toEqual({
            keys: ["Gorgon", "Medusa"],
            secondaryKeys: ["shield"],
            selectiveLogic: "and_all",
            content: "Her gaze turns the living to stone.",
            comment: "Medusa",
            constant: false,
            enabled: true,
            useRegex: false,
            order: 120,
            raw: {id: 0, selective: true, position: "after_char", extensions: {selectiveLogic: 3, probability: 50}}
        });
        expect(book.entries[1]).toMatchObject({constant: true, enabled: false, order: 10, selectiveLogic: "and_any"});
    });

    it("reads a SillyTavern file, marking regex entries and moving the rest under extensions", () => {
        const book = parseLorebook(fileBook);

        expect(book.name).toBe("");
        expect(book.raw).toEqual({originalData: {name: "Old"}});
        expect(book.entries[0]).toMatchObject({
            keys: ["/gorg\\w+/i", "/medusa/"],
            useRegex: true,
            enabled: false,
            selectiveLogic: "not_any",
            raw: {extensions: {uid: 0, position: 4, depth: 2}}
        });
    });

    it("rejects other JSON", () => {
        expect(() => parseLorebook({name: "x"})).toThrow("Not a lorebook");
        expect(() => parseLorebook({entries: "x"})).toThrow("Not a lorebook");
        expect(() => parseLorebook([])).toThrow("Not a lorebook");
    });
});

describe("with a database", () => {
    let db: Database;
    let characterId: string;

    beforeEach(async () => {
        db = await createTestDatabase();
        characterId = db.run(
            db.query.insertInto("character").values({name: "Perseus", prompt: "", greetings: "[]"}).returning("id")
        ).id;
    });

    it("imports a book linked to the character and exports it as a character_book again", () => {
        importLorebook(db, parseLorebook(cardBook), characterId);

        const exported = characterBookFromDb(db, characterId)!;
        expect(exported).toMatchObject({
            name: "The Argolid",
            description: "Places and people around Argos.",
            scan_depth: 3,
            extensions: {someapp: true}
        });
        const entries = exported.entries as Record<string, unknown>[];
        // Sorted by order, so the constant entry with order 10 comes first.
        expect(entries[0]).toMatchObject({keys: [], constant: true, enabled: false, insertion_order: 10});
        expect(entries[1]).toMatchObject({
            id: 1,
            keys: ["Gorgon", "Medusa"],
            secondary_keys: ["shield"],
            insertion_order: 120,
            position: "after_char",
            selective: true,
            extensions: {selectiveLogic: 3, probability: 50}
        });
        // The export is a valid import.
        expect(parseLorebook(exported).entries).toHaveLength(2);
    });

    it("has no book for a character without lore", () => {
        expect(characterBookFromDb(db, characterId)).toBeUndefined();
    });
});
