import type {Selectable} from "kysely";
import {describe, expect, it} from "vitest";

import type {Message} from "../../src/db/schema.ts";
import {MessageTree} from "../../src/prompt/messageTree.ts";

const message = (id: string, parentId: string | null, createdAt: string): Selectable<Message> => ({
    id,
    parentId,
    createdAt,
    conversationId: "c",
    role: "user",
    content: id,
    thinking: null,
    error: null,
    connectionId: null,
    model: null,
    promptTokens: null,
    completionTokens: null,
    attachmentImageId: null,
    shownImageId: null,
    completedAt: createdAt
});

// greeting -> question -> {reply1, reply2 -> followup -> {answer1, answer2}}
const messages = [
    message("greeting", null, "2026-01-01 00:00:00.000"),
    message("question", "greeting", "2026-01-01 00:00:01.000"),
    message("reply1", "question", "2026-01-01 00:00:02.000"),
    message("reply2", "question", "2026-01-01 00:00:03.000"),
    message("followup", "reply2", "2026-01-01 00:00:04.000"),
    message("answer1", "followup", "2026-01-01 00:00:05.000"),
    message("answer2", "followup", "2026-01-01 00:00:06.000")
];

const ids = (tree: MessageTree, leafId: string | null) => tree.activePath(leafId).map(entry => entry.message.id);

describe("MessageTree", () => {
    it("walks from the root to the leaf", () => {
        const tree = new MessageTree(messages);

        expect(ids(tree, "answer1")).toEqual(["greeting", "question", "reply2", "followup", "answer1"]);
        expect(ids(tree, "reply1")).toEqual(["greeting", "question", "reply1"]);
    });

    it("reports each message's position among its siblings", () => {
        const path = new MessageTree(messages).activePath("answer1");

        expect(path.map(entry => [entry.index, entry.siblings.length])).toEqual([
            [0, 1],
            [0, 1],
            [1, 2],
            [0, 1],
            [0, 2]
        ]);
        expect(path[2]!.siblings.map(sibling => sibling.id)).toEqual(["reply1", "reply2"]);
    });

    it("counts the messages below each one", () => {
        const path = new MessageTree(messages).activePath("reply1");

        expect(path.map(entry => [entry.message.id, entry.childCount])).toEqual([
            ["greeting", 1],
            ["question", 2],
            ["reply1", 0]
        ]);
    });

    it("follows the newest branches when there is no leaf", () => {
        const tree = new MessageTree(messages);

        expect(ids(tree, null)).toEqual(["greeting", "question", "reply2", "followup", "answer2"]);
        expect(ids(tree, "unknown")).toEqual(ids(tree, null));
    });

    it("orders siblings by creation time with the id as tiebreaker", () => {
        const tree = new MessageTree([
            message("b", null, "2026-01-01 00:00:00.000"),
            message("a", null, "2026-01-01 00:00:00.000"),
            message("c", null, "2026-01-01 00:00:00.000")
        ]);

        expect(tree.activePath("a")[0]!.siblings.map(sibling => sibling.id)).toEqual(["a", "b", "c"]);
    });

    it("finds the newest leaf below a message", () => {
        const tree = new MessageTree(messages);

        expect(tree.newestLeaf("reply2")?.id).toBe("answer2");
        expect(tree.newestLeaf("reply1")?.id).toBe("reply1");
        expect(tree.newestLeaf("unknown")).toBeUndefined();
    });

    it("collects a message and everything below it on every branch", () => {
        const tree = new MessageTree(messages);

        expect(tree.subtree("question").map(entry => entry.id)).toEqual([
            "question",
            "reply1",
            "reply2",
            "followup",
            "answer1",
            "answer2"
        ]);
        expect(tree.subtree("answer1").map(entry => entry.id)).toEqual(["answer1"]);
        expect(tree.subtree("unknown")).toEqual([]);
    });

    it("picks the leaf to show after deleting a message", () => {
        const tree = new MessageTree(messages);

        // The previous sibling wins, and the path continues down its newest replies.
        expect(tree.leafAfterDeleting("reply2")?.id).toBe("reply1");
        expect(tree.leafAfterDeleting("answer1")?.id).toBe("answer2");
        // Without siblings the parent is what remains.
        expect(tree.leafAfterDeleting("followup")?.id).toBe("reply2");
        expect(tree.leafAfterDeleting("greeting")).toBeUndefined();
        expect(tree.leafAfterDeleting("unknown")).toBeUndefined();
    });

    it("is empty without messages", () => {
        const tree = new MessageTree([]);

        expect(tree.activePath(null)).toEqual([]);
        expect(tree.newestLeaf(null)).toBeUndefined();
    });
});
