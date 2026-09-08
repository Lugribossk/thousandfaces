export type MacroNames = {char: string; user: string};

/**
 * Fills in the {{char}} and {{user}} macros that character cards use for the character's and the user's names. Only these
 * two are supported. They are stored literally so a renamed character or persona applies to old text as well.
 */
export const resolveMacros = (text: string, {char, user}: MacroNames): string =>
    text.replace(/\{\{\s*(char|user)\s*\}\}/gi, (_match, name: string) =>
        name.toLowerCase() === "char" ? char : user
    );

/** The user's name where no persona is at hand: a conversation whose persona was deleted, or previews outside one. */
export const fallbackUserName = "User";
