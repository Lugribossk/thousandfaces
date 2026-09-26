import {beforeEach, describe, expect, it} from "vitest";

import type {Database} from "../../src/db/Database.ts";
import {deleteUnusedAttachments} from "../../src/images/deleteUnusedAttachments.ts";
import {createTestDatabase} from "../support/utils.tsx";

describe("deleteUnusedAttachments", () => {
    let db: Database;
    let conversationId: string;

    const insertImage = () =>
        db.run(
            db.query
                .insertInto("image")
                .values({mimeType: "image/png", width: 1, height: 1, data: new Uint8Array([1])})
                .returning("id")
        ).id;
    const insertMessage = (attachmentImageId: string | null) =>
        db.run(
            db.query
                .insertInto("message")
                .values({conversationId, role: "user", content: "Hi", parentId: null, attachmentImageId})
                .returning("id")
        ).id;
    const imageIds = () => db.findAll(db.query.selectFrom("image").select("id")).map(row => row.id);

    beforeEach(async () => {
        db = await createTestDatabase();
        const {id: characterId} = db.run(
            db.query.insertInto("character").values({name: "Perseus", prompt: ""}).returning("id")
        );
        conversationId = db.run(
            db.query.insertInto("conversation").values({characterId, name: "One", prompt: ""}).returning("id")
        ).id;
    });

    it("deletes only the given images that no message has attached", () => {
        const unused = insertImage();
        const shared = insertImage();
        const unrelated = insertImage();
        const original = insertMessage(unused);
        const edited = insertMessage(shared);
        insertMessage(shared);
        db.run(db.query.deleteFrom("message").where("id", "in", [original, edited]));

        deleteUnusedAttachments(db, [unused, shared]);

        expect(imageIds().sort()).toEqual([shared, unrelated].sort());
    });

    it("does nothing without images", () => {
        const image = insertImage();

        deleteUnusedAttachments(db, []);

        expect(imageIds()).toEqual([image]);
    });
});
