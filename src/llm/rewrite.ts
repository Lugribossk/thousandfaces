/**
 * The final user message for rewriting a reply: the conversation so far and the current draft go as real messages, so
 * only the task itself is spelled out here. An empty direction is the super-regenerate: another take, deliberately
 * unlike the draft.
 */
export const rewriteInstruction = (characterName: string, direction: string): string =>
    [
        `The last message above is the current draft of ${characterName}'s reply.`,
        direction.trim() === ""
            ? "Rewrite it with a substantially different approach: another angle on the scene, different emphasis " +
              "or pacing, not a light rewording."
            : `Rewrite it following this direction: ${direction.trim()}`,
        "Keep who the character is and what has happened. Reply with only the rewritten message, in the same " +
            "roleplay formatting, and nothing else."
    ].join("\n\n");
