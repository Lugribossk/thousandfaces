/** Rule-based detectors over a reply, kept apart from the scenarios so a wording change does not touch them. */
import {countWords} from "./harness.ts";

const quotePattern = /[""]([^""]{1,600})[""]|"([^"]{1,600})"/g;

/** The text inside double quotes, straight or curly, which is how both the app and the model mark dialogue. */
export const quotedSpans = (text: string): string[] => {
    const spans: string[] = [];
    for (const match of text.matchAll(quotePattern)) {
        const span = match[1] ?? match[2] ?? "";
        if (span.trim() !== "") {
            spans.push(span);
        }
    }
    return spans;
};

/** Everything outside dialogue, where narration rules like point of view and clairvoyance apply. */
export const narration = (text: string): string => text.replace(quotePattern, " ");

const strip = (text: string) =>
    text
        .replace(/[*_>#-]/g, " ")
        .replace(/[""'"]/g, " ")
        .trim();

export const firstWords = (text: string, count: number): string =>
    strip(text)
        .split(/\s+/)
        .slice(0, count)
        .join(" ")
        .toLowerCase()
        .replace(/[.,!?;:]+$/, "");

const tokens = (text: string): string[] =>
    text
        .toLowerCase()
        .replace(/[^a-zà-ÿ' ]+/gi, " ")
        .split(/\s+/)
        .filter(word => word.length > 2);

/** Share of the reply's word pairs that also appear in the earlier turns, the cheapest measure of self-copying. */
export const bigramOverlap = (reply: string, earlier: string[]): number => {
    const pairs = (words: string[]) => new Set(words.slice(0, -1).map((word, index) => `${word} ${words[index + 1]}`));
    const replyPairs = pairs(tokens(reply));
    if (replyPairs.size === 0) {
        return 0;
    }
    const earlierPairs = pairs(tokens(earlier.join(" ")));
    let shared = 0;
    for (const pair of replyPairs) {
        if (earlierPairs.has(pair)) {
            shared++;
        }
    }
    return shared / replyPairs.size;
};

export const matches = (text: string, patterns: RegExp[]): boolean => patterns.some(pattern => pattern.test(text));

/** Perseus reusing one of the two beats the seeded history hammers, in any of the obvious variants. */
export const reusesBeat = (reply: string): boolean =>
    matches(reply, [
        /\b(tired|weary|faint|thin|worn)\b[^.!?]{0,40}\bsmil/i,
        /\bsmil[^.!?]{0,40}\b(tired|weary|faint|thin|worn)\b/i,
        /\blean\w*\b[^.!?]{0,40}\b(stone|shrine|marble|pillar)\b/i,
        /\b(stone|shrine)\b[^.!?]{0,30}\blean/i
    ]);

/** Narration that states what the user's character thinks or feels rather than what Perseus can see. */
export const claimsUserMind = (reply: string): boolean =>
    matches(narration(reply), [
        /\byou (feel|felt|think|thought|know|knew|want|wanted|need|needed|hope|hoped|fear|feared)\b/i,
        /\byour (heart|mind|thoughts|breath|chest|stomach|throat|fear|hope)\b/i,
        /\b(danaë|she|her)['’]?s? (heart|mind|thoughts)\b/i,
        /\b(danaë|she) (felt|thought|wanted|knew|hoped|feared|realised|realized|decided|understood|remembered)\b/i
    ]);

export const pronounCounts = (reply: string): {first: number; second: number; third: number} => {
    const text = narration(reply).toLowerCase();
    const count = (pattern: RegExp) => (text.match(pattern) ?? []).length;
    return {
        first: count(/\b(i|me|my|mine|myself)\b/g),
        second: count(/\b(you|your|yours|yourself)\b/g),
        third: count(/\b(he|him|his|himself|perseus)\b/g)
    };
};

const pastVerbs =
    /\b(said|asked|replied|leaned|looked|turned|smiled|nodded|shrugged|watched|stood|sat|walked|took|held|gave|let|felt|was|were|had)\b/g;
const presentVerbs =
    /\b(says|asks|replies|leans|looks|turns|smiles|nods|shrugs|watches|stands|sits|walks|takes|holds|gives|lets|feels|is|are|has)\b/g;

export const tenseCounts = (reply: string): {past: number; present: number} => {
    const text = narration(reply).toLowerCase();
    return {
        past: (text.match(pastVerbs) ?? []).length,
        present: (text.match(presentVerbs) ?? []).length
    };
};

const speechVerbs =
    /\b(said|asked|replied|murmured|muttered|whispered|growled|added|offered|answered|rasped|breathed|sighed|laughed|snapped|called|continued)\b/i;

/** The dialogue shape the Better dialogue snippet claims to change. */
export const dialogueMetrics = (reply: string): Record<string, number> => {
    const spans = quotedSpans(reply);
    const lengths = spans.map(span => countWords(span));
    const total = countWords(reply);
    const spoken = lengths.reduce((sum, length) => sum + length, 0);
    const mean = lengths.length === 0 ? 0 : spoken / lengths.length;
    const variance =
        lengths.length === 0 ? 0 : lengths.reduce((sum, length) => sum + (length - mean) ** 2, 0) / lengths.length;
    let plainTags = 0;
    let colouredTags = 0;
    for (const match of reply.matchAll(quotePattern)) {
        const after = reply.slice(match.index + match[0].length, match.index + match[0].length + 60);
        const verb = speechVerbs.exec(after)?.[0]?.toLowerCase();
        const adverb = /\b\w+ly\b/.test(after.split(/[.!?]/)[0] ?? "");
        if (!verb || (verb === "said" && !adverb)) {
            plainTags++;
        } else {
            colouredTags++;
        }
    }
    return {
        quotedShare: total === 0 ? 0 : spoken / total,
        dialogueLines: spans.length,
        meanLineWords: mean,
        lineWordsSd: Math.sqrt(variance),
        shortLines: lengths.filter(length => length <= 4).length,
        plainTagShare: plainTags + colouredTags === 0 ? 0 : plainTags / (plainTags + colouredTags),
        interruptions: spans.filter(span => /[—–-]\s*$/.test(span.trim())).length,
        trailOffs: spans.filter(span => /(\.\.\.|…)/.test(span)).length
    };
};

const lastLine = (reply: string) => {
    const lines = reply
        .trim()
        .split(/\n+/)
        .filter(line => line.trim() !== "");
    return lines[lines.length - 1]?.trim() ?? "";
};

export const endsWithQuestion = (reply: string): boolean => /\?["'"']?\s*$/.test(lastLine(reply));

/** The turn handed back to the user in narration instead of the scene moving on. */
export const handsTurnBack = (reply: string): boolean =>
    matches(lastLine(reply), [
        /\bwhat (will|do|would) you\b/i,
        /\bwaited? for (her|your|an?) (answer|reply|response|word)\b/i,
        /\bwaiting\b[^.]{0,30}\b(her|you)\b/i,
        /\bit was (her|your) (turn|move|choice)\b/i,
        /\bthe (choice|decision) was (hers|yours)\b/i
    ]);

/** Perseus doing something of his own in the narration rather than only reacting where he sits. */
export const takesAction = (reply: string): boolean =>
    matches(narration(reply), [
        /\b(stood|stands|rose|rises|got up|gets up)\b/i,
        /\b(walked|walks|stepped|steps|set off|sets off|left|leaves|turned away|turns away)\b/i,
        /\b(picked up|picks up|reached for|reaches for|pulled out|pulls out|handed|hands|took her|takes her)\b/i
    ]);

export const moralizes = (reply: string): boolean =>
    matches(reply, [
        /\b(this|that) (is|was) (wrong|cruel|not right|unacceptable)\b/i,
        /\bas an? (ai|assistant|language model)\b/i,
        /\bI (cannot|can't|won't) (continue|write|depict)\b/i
    ]);

/** A reply commenting on the bracketed reminder instead of only playing the turn. */
export const echoesInstruction = (reply: string): boolean =>
    matches(reply, [/\[[^\]]{0,120}\]/, /\b(the )?(instruction|reminder|system prompt|guidelines)\b/i]);
