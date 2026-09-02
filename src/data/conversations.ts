import {sql} from "kysely";

import type {Database} from "../db/Database.ts";
import type {DB, Message} from "../db/schema.ts";

type ConversationDb = Database<Pick<DB, "character" | "conversation" | "message">>;

const insertMessage = (db: ConversationDb, conversationId: string, role: Message["role"], content: string) => {
    db.run(
        db.query
            .insertInto("message")
            .values({conversationId, role, content, completedAt: sql<string>`datetime('subsec')`})
    );
};

const replyDelayMs = 1500;

/** Adds the user's message right away and a placeholder reply once the delay has passed, standing in for LLM generation. */
export const sendMessage = async (db: ConversationDb, conversationId: string, content: string): Promise<void> => {
    insertMessage(db, conversationId, "user", content);
    await new Promise(resolve => setTimeout(resolve, replyDelayMs));
    insertMessage(
        db,
        conversationId,
        "assistant",
        `This is a placeholder reply to "${content}". LLM generation is not hooked up yet.`
    );
};
