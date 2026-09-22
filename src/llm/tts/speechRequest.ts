/**
 * The language to ask the speech server for, from what the conversation says its replies are written in: English when
 * nothing is set, the primary subtag of a BCP 47 code like 'fr' or 'pt-BR', and nothing for a language written out in
 * words, which leaves the server to detect it.
 */
export const speechLanguage = (conversationLanguage: string): string | undefined => {
    const language = conversationLanguage.trim();
    if (language === "") {
        return "en";
    }
    const code = /^([a-z]{2,3})(?:[-_]|$)/i.exec(language);
    return code ? code[1]!.toLowerCase() : undefined;
};

/**
 * A seed for the speech of a message, from its id, so playing it again gives the same audio while another take of the
 * reply gets a new one. FNV-1a over the id, kept positive since the server takes a signed integer.
 */
export const messageSeed = (messageId: string): number => {
    let hash = 0x811c9dc5;
    for (let i = 0; i < messageId.length; i++) {
        hash ^= messageId.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash & 0x7fffffff || 1;
};
