/**
 * The separators cards in the wild use to tack a title or scenario name onto the character's name, first match wins:
 * "Name | Title" and "Name || Title", "Name - Title" with the spaces on both sides so hyphenated names stay whole,
 * "Name — Title" with an em or en dash and any spacing, "Name [Title]" and "Name (Title)". A comma is not one, since
 * "A, B and C" is how multi-character cards are named.
 */
const separators = [
    /^(.+?)\s*\|{1,2}\s*(.+)$/,
    /^(.+?)(?:\s+-\s+|\s*[—–]\s*)(.+)$/,
    /^(.+?)\s*\[(.+)\]$/,
    /^(.+?)\s*\((.+)\)$/
];

/** Splits a card's name into the character's name and the subtitle tacked onto it, if any. */
export const splitCardName = (cardName: string): {name: string; subtitle: string} => {
    const trimmed = cardName.trim();
    for (const separator of separators) {
        const match = trimmed.match(separator);
        if (match) {
            const [, name, subtitle] = match as unknown as [string, string, string];
            if (name.trim() !== "" && subtitle.trim() !== "") {
                return {name: name.trim(), subtitle: subtitle.trim()};
            }
        }
    }
    return {name: trimmed, subtitle: ""};
};

/** The name as it goes back into a card, with the subtitle after the most common separator. */
export const joinCardName = (name: string, subtitle: string): string =>
    subtitle.trim() === "" ? name : `${name} | ${subtitle.trim()}`;
