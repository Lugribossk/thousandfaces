import {fallbackUserName} from "../data/macros.ts";
import type {Database} from "../db/Database.ts";
import type {DB} from "../db/schema.ts";

/** The name {{user}} resolves to in a conversation. Read live, so renaming the persona applies to old text too. */
export const personaName = (db: Database<Pick<DB, "persona">>, personaId: string | null): string => {
    if (personaId === null) {
        return fallbackUserName;
    }
    const persona = db.findOne(db.query.selectFrom("persona").select("name").where("id", "=", personaId));
    return persona?.name ?? fallbackUserName;
};

/**
 * The persona a new conversation with the character starts with: the one used in the newest conversation with them, or
 * else the oldest persona, which is the one every database starts with.
 */
export const defaultPersonaId = (
    db: Database<Pick<DB, "conversation" | "persona">>,
    characterId: string
): string | undefined => {
    const latest = db.findOne(
        db.query
            .selectFrom("conversation")
            .innerJoin("persona", "persona.id", "conversation.personaId")
            .select("persona.id")
            .where("conversation.characterId", "=", characterId)
            .orderBy("conversation.createdAt", "desc")
            .limit(1)
    );
    return latest?.id ?? db.findOne(db.query.selectFrom("persona").select("id").orderBy("createdAt").limit(1))?.id;
};

/** The persona description as a part of the conversation prompt, or empty when there is nothing to say. */
export const personaPromptPart = (description: string): string =>
    description.trim() === "" ? "" : `About {{user}}, whom the user plays:\n${description.trim()}`;
