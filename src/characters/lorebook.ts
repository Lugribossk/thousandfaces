import type {Insertable} from "kysely";

import type {Database} from "../db/Database.ts";
import type {DB, LoreEntry} from "../db/schema.ts";

type LoreDb = Database<Pick<DB, "characterLorebook" | "loreEntry" | "lorebook">>;

type SelectiveLogic = "and_any" | "and_all" | "not_any" | "not_all";

/** An entry as the app stores it, with the fields it does not honor kept verbatim in raw. */
export type LoreEntryFields = {
    keys: string[];
    secondaryKeys: string[];
    selectiveLogic: SelectiveLogic;
    content: string;
    comment: string;
    constant: boolean;
    enabled: boolean;
    useRegex: boolean;
    order: number;
    raw: Record<string, unknown> | null;
};

export type LorebookFields = {
    name: string;
    description: string;
    /** The book's own fields the app does not use, verbatim. */
    raw: Record<string, unknown> | null;
    entries: LoreEntryFields[];
};

/** SillyTavern numbers the logic, the card spec puts the same number under extensions. */
const selectiveLogicByNumber: Record<number, SelectiveLogic> = {0: "and_any", 1: "not_all", 2: "not_any", 3: "and_all"};
const selectiveLogicNumber: Record<SelectiveLogic, number> = {and_any: 0, not_all: 1, not_any: 2, and_all: 3};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** A key of the form /pattern/flags is how SillyTavern files mark regex keys, which cards flag on the entry instead. */
const isRegexKey = (key: string): boolean => /^\/.+\/[a-z]*$/.test(key);

/**
 * Reads a lorebook from either shape it comes in: a card's embedded `character_book`, whose entries are an array in
 * snake_case, or a SillyTavern World Info file, whose entries are an object keyed by uid in camelCase. Throws when it is
 * neither.
 */
export const parseLorebook = (json: unknown): LorebookFields => {
    if (!isRecord(json) || !("entries" in json)) {
        throw new Error("Not a lorebook.");
    }
    const {entries, name, description, ...rest} = json;
    if (Array.isArray(entries)) {
        return {
            name: text(name),
            description: text(description),
            raw: Object.keys(rest).length > 0 ? rest : null,
            entries: entries.filter(isRecord).map(cardEntry)
        };
    }
    if (isRecord(entries)) {
        return {
            name: text(name),
            description: text(description),
            raw: Object.keys(rest).length > 0 ? rest : null,
            entries: Object.values(entries).filter(isRecord).map(fileEntry)
        };
    }
    throw new Error("Not a lorebook.");
};

/** A card `character_book` entry. What the app does not read stays in raw in the card's own shape. */
const cardEntry = (entry: Record<string, unknown>): LoreEntryFields => {
    const {
        keys,
        secondary_keys: secondaryKeys,
        content,
        comment,
        constant,
        enabled,
        use_regex: useRegex,
        insertion_order: order,
        ...raw
    } = entry;
    const extensions = isRecord(raw.extensions) ? raw.extensions : {};
    const logic =
        typeof extensions.selectiveLogic === "number" ? selectiveLogicByNumber[extensions.selectiveLogic] : undefined;
    return {
        keys: strings(keys),
        secondaryKeys: strings(secondaryKeys),
        selectiveLogic: logic ?? "and_any",
        content: text(content),
        comment: text(comment),
        constant: constant === true,
        enabled: enabled !== false,
        useRegex: useRegex === true,
        order: typeof order === "number" ? order : 100,
        raw: Object.keys(raw).length > 0 ? raw : null
    };
};

/**
 * A SillyTavern file entry. The leftover fields go under extensions, which is where the card spec puts SillyTavern's
 * own fields, so an export as a card comes out in the documented shape. Regex keys are marked per key in the file; the
 * entry only becomes a regex entry when all of its keys are, since the two kinds cannot be mixed on one entry here.
 */
const fileEntry = (entry: Record<string, unknown>): LoreEntryFields => {
    const {key, keysecondary, content, comment, constant, disable, order, selectiveLogic, ...leftover} = entry;
    const keys = strings(key);
    const logic = typeof selectiveLogic === "number" ? selectiveLogicByNumber[selectiveLogic] : undefined;
    return {
        keys,
        secondaryKeys: strings(keysecondary),
        selectiveLogic: logic ?? "and_any",
        content: text(content),
        comment: text(comment),
        constant: constant === true,
        enabled: disable !== true,
        useRegex: keys.length > 0 && keys.every(isRegexKey),
        order: typeof order === "number" ? order : 100,
        raw: Object.keys(leftover).length > 0 ? {extensions: leftover} : null
    };
};

/** Inserts the book with its entries, linked to the character when given. Returns the book's id. */
export const importLorebook = (db: LoreDb, book: LorebookFields, characterId?: string): string => {
    using tx = db.transaction();
    const {id} = db.run(
        db.query
            .insertInto("lorebook")
            .values({name: book.name, description: book.description, raw: book.raw && JSON.stringify(book.raw)})
            .returning("id")
    );
    if (book.entries.length > 0) {
        db.run(db.query.insertInto("loreEntry").values(book.entries.map(entry => toRow(id, entry))));
    }
    if (characterId) {
        db.run(db.query.insertInto("characterLorebook").values({characterId, lorebookId: id}));
    }
    tx.commit();
    return id;
};

const toRow = (lorebookId: string, entry: LoreEntryFields): Insertable<LoreEntry> => ({
    lorebookId,
    keys: JSON.stringify(entry.keys),
    secondaryKeys: JSON.stringify(entry.secondaryKeys),
    selectiveLogic: entry.selectiveLogic,
    content: entry.content,
    comment: entry.comment,
    constant: entry.constant ? 1 : 0,
    enabled: entry.enabled ? 1 : 0,
    useRegex: entry.useRegex ? 1 : 0,
    order: entry.order,
    raw: entry.raw && JSON.stringify(entry.raw)
});

/**
 * The character's lore as one card `character_book`, or undefined when no book is linked. A card holds a single book,
 * so several linked books are merged under the first one's name. The fields the app does not honor come back out of
 * raw, with the honored ones written over them.
 */
export const characterBookFromDb = (db: LoreDb, characterId: string): Record<string, unknown> | undefined => {
    const books = db.findAll(
        db.query
            .selectFrom("lorebook")
            .innerJoin("characterLorebook", "characterLorebook.lorebookId", "lorebook.id")
            .selectAll("lorebook")
            .where("characterLorebook.characterId", "=", characterId)
            .orderBy("characterLorebook.createdAt")
    );
    const [first] = books;
    if (!first) {
        return undefined;
    }
    const entries = db.findAll(
        db.query
            .selectFrom("loreEntry")
            .selectAll()
            .where(
                "lorebookId",
                "in",
                books.map(book => book.id)
            )
            .orderBy("order")
            .orderBy("createdAt")
    );
    return {
        ...first.raw,
        name: first.name,
        description: first.description,
        entries: entries.map((entry, index) => {
            const extensions = isRecord(entry.raw?.extensions) ? entry.raw.extensions : {};
            return {
                position: "before_char",
                ...entry.raw,
                id: index,
                keys: entry.keys,
                secondary_keys: entry.secondaryKeys,
                comment: entry.comment,
                content: entry.content,
                constant: entry.constant === 1,
                selective: true,
                insertion_order: entry.order,
                enabled: entry.enabled === 1,
                use_regex: entry.useRegex === 1,
                extensions: {...extensions, selectiveLogic: selectiveLogicNumber[entry.selectiveLogic]}
            };
        })
    };
};
