import type {Database} from "../../db/Database.ts";

import type {Voice} from "./ResolvedTts.ts";

/**
 * The voice a character's replies are read in, from its voice mode. A mode whose settings are missing, like a sample
 * without a transcript, falls back to the default voice rather than failing every sentence.
 */
export const characterVoice = (db: Database, characterId: string): Voice => {
    const character = db.findOne(
        db.query.selectFrom("character").select(["voiceMode", "voiceInstructions"]).where("id", "=", characterId)
    );
    if (!character) {
        return {kind: "default"};
    }
    if (character.voiceMode === "description" && character.voiceInstructions.trim() !== "") {
        return {kind: "description", instructions: character.voiceInstructions.trim()};
    }
    if (character.voiceMode === "sample") {
        const sample = db.findOne(
            db.query.selectFrom("voiceSample").select(["data", "transcript"]).where("characterId", "=", characterId)
        );
        if (sample && sample.transcript.trim() !== "") {
            return {kind: "sample", wav: sample.data, transcript: sample.transcript.trim()};
        }
    }
    return {kind: "default"};
};
