import {concatBytes, crc32, fromBase64, toBase64} from "../data/bytes.ts";
import type {Database} from "../db/Database.ts";
import type {DB} from "../db/schema.ts";
import {readImageInfo} from "../images/imageInfo.ts";

import {joinCardName, splitCardName} from "./cardName.ts";
import {greetingCardText, plainGreetings, replaceGreetings} from "./greetings.ts";
import {characterBookFromDb, importLorebook, parseLorebook} from "./lorebook.ts";

/**
 * A Tavern character card in its v2/v3 wrapper shape: a spec marker and the fields under `data`. Cards are kept verbatim
 * apart from the fields the app owns, so anything else in here passes through import and export untouched.
 */
type CharacterCard = Record<string, unknown> & {data: Record<string, unknown>};

/** The parts of a card the app has its own columns for. */
type CharacterFields = {
    name: string;
    subtitle: string;
    prompt: string;
    scenario: string;
    examples: string;
    creatorNotes: string;
    greetings: string[];
};

type CardDb = Database<Pick<DB, "character" | "characterLorebook" | "greeting" | "image" | "loreEntry" | "lorebook">>;

/** The PNG text chunk keywords cards are stored under, newest spec first. */
const chunkKeywords = ["ccv3", "chara"];

// PNG chunk types and keywords are latin1, the card JSON is utf8, and what is encoded is ASCII either way.
const latin1 = new TextDecoder("latin1");
const utf8 = new TextDecoder();
const ascii = new TextEncoder();

const uint32 = (value: number): Uint8Array => {
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, value);
    return bytes;
};

/**
 * Accepts the JSON of a v1, v2 or v3 card. v1 cards, which are the bare fields without a wrapper, are wrapped as v2 so
 * the rest of the code only sees one shape. Throws when it is not a card.
 */
export const parseCharacterCard = (json: unknown): CharacterCard => {
    if (typeof json !== "object" || json === null || Array.isArray(json)) {
        throw new Error("Not a character card.");
    }
    const record = json as Record<string, unknown>;
    if (typeof record.spec === "string" && record.spec.startsWith("chara_card_v")) {
        const {data} = record;
        if (typeof data !== "object" || data === null || Array.isArray(data)) {
            throw new Error("The character card has no data.");
        }
        return {...record, data: data as Record<string, unknown>};
    }
    if (typeof record.name === "string") {
        return {spec: "chara_card_v2", spec_version: "2.0", data: record};
    }
    throw new Error("Not a character card.");
};

/** The card embedded in a PNG's text chunks, if any. */
export const readCardFromPng = (text: Record<string, string>): CharacterCard | undefined => {
    for (const keyword of chunkKeywords) {
        const encoded = text[keyword];
        if (encoded !== undefined) {
            return parseCharacterCard(JSON.parse(utf8.decode(fromBase64(encoded))));
        }
    }
    return undefined;
};

/**
 * Maps a card onto the app's fields. Description and personality both just describe the character and every frontend
 * sends them back to back, so they are folded into one prompt. The card's own system prompt and post-history
 * instructions are deliberately left out: a card cannot know what suits the user's model. A title tacked onto the name
 * becomes the subtitle.
 */
export const characterFromCard = ({data}: CharacterCard): CharacterFields => {
    const text = (key: string): string => (typeof data[key] === "string" ? data[key] : "");
    const alternates = Array.isArray(data.alternate_greetings) ? data.alternate_greetings : [];
    return {
        ...splitCardName(text("name")),
        prompt: [text("description"), text("personality")]
            .map(part => part.trim())
            .filter(part => part !== "")
            .join("\n\n"),
        scenario: text("scenario"),
        examples: text("mes_example"),
        creatorNotes: text("creator_notes"),
        greetings: [text("first_mes"), ...alternates.filter(item => typeof item === "string")].filter(
            greeting => greeting.trim() !== ""
        )
    };
};

/**
 * Writes the app's fields back into the card the character came from, or into an empty v2 card. Every card field that
 * import reads is overwritten, personality is cleared since it was folded into the prompt, and the subtitle goes back
 * onto the name, so importing the result again gives the same character.
 */
export const cardFromCharacter = (fields: CharacterFields, card: Record<string, unknown> | null): CharacterCard => {
    const base = card ? parseCharacterCard(card) : {spec: "chara_card_v2", spec_version: "2.0", data: {}};
    const data = base.data;
    return {
        ...base,
        data: {
            // Required by the v2 spec, filled in when the card did not have them.
            system_prompt: "",
            post_history_instructions: "",
            tags: [],
            creator: "",
            character_version: "",
            extensions: {},
            ...data,
            name: joinCardName(fields.name, fields.subtitle),
            description: fields.prompt,
            personality: "",
            scenario: fields.scenario,
            mes_example: fields.examples,
            creator_notes: fields.creatorNotes,
            first_mes: fields.greetings[0] ?? "",
            alternate_greetings: fields.greetings.slice(1)
        }
    };
};

/**
 * Returns the PNG with the card in its text chunks, replacing any card already there. Written under both keywords, as
 * a v2 card for older readers and a v3 card for newer ones.
 */
export const embedCardInPng = (png: Uint8Array, card: CharacterCard): Uint8Array => {
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    const signatureLength = 8;
    const parts: Uint8Array[] = [png.subarray(0, signatureLength)];

    let offset = signatureLength;
    while (offset + 8 <= png.length) {
        const length = view.getUint32(offset);
        const type = latin1.decode(png.subarray(offset + 4, offset + 8));
        const chunk = png.subarray(offset, offset + 12 + length);
        const keyword = type === "tEXt" ? latin1.decode(chunk.subarray(8, 8 + length)).split("\0")[0]! : "";
        if (type === "IEND") {
            parts.push(
                textChunk("chara", {...card, spec: "chara_card_v2", spec_version: "2.0"}),
                textChunk("ccv3", {...card, spec: "chara_card_v3", spec_version: "3.0"})
            );
        }
        if (!chunkKeywords.includes(keyword)) {
            parts.push(chunk);
        }
        offset += 12 + length;
    }
    return concatBytes(parts);
};

const textChunk = (keyword: string, card: CharacterCard): Uint8Array => {
    const data = concatBytes([
        ascii.encode(keyword),
        new Uint8Array([0]),
        ascii.encode(toBase64(ascii.encode(JSON.stringify(card))))
    ]);
    const typeAndData = concatBytes([ascii.encode("tEXt"), data]);
    return concatBytes([uint32(data.length), typeAndData, uint32(crc32(typeAndData))]);
};

/**
 * Creates a character from a card file, either a PNG with the card embedded, which also becomes the avatar, or the bare
 * JSON. Returns the new character's id. Images linked in the greetings are not downloaded here, see fetchGreetingImages.
 */
export const importCharacterCard = (db: CardDb, file: Uint8Array, fileName: string): string => {
    let card: CharacterCard;
    const info = readImageInfo(file);
    if (info?.mimeType === "image/png") {
        const embedded = readCardFromPng(info.text);
        if (!embedded) {
            throw new Error("The image has no character card in it.");
        }
        card = embedded;
    } else if (fileName.toLowerCase().endsWith(".json")) {
        card = parseCharacterCard(JSON.parse(utf8.decode(file)));
    } else {
        throw new Error("Only PNG and JSON character cards are supported.");
    }

    const fields = characterFromCard(card);
    if (fields.name === "") {
        throw new Error("The character card has no name.");
    }
    using tx = db.transaction();
    let avatarImageId: string | null = null;
    if (info?.mimeType === "image/png") {
        avatarImageId = db.run(
            db.query
                .insertInto("image")
                .values({mimeType: info.mimeType, width: info.width, height: info.height, data: file})
                .returning("id")
        ).id;
    }
    const {greetings, ...columns} = fields;
    const {id} = db.run(
        db.query
            .insertInto("character")
            .values({...columns, card: JSON.stringify(card), avatarImageId})
            .returning("id")
    );
    replaceGreetings(db, id, plainGreetings(greetings));
    // The embedded lorebook becomes a book of its own, linked to the character, named after it when the book has no name.
    if (typeof card.data.character_book === "object" && card.data.character_book !== null) {
        const book = parseLorebook(card.data.character_book);
        importLorebook(db, {...book, name: book.name || fields.name}, id);
    }
    tx.commit();
    return id;
};

/** The character as a card PNG. Needs a PNG avatar to embed the card in, other formats cannot carry it. */
export const exportCharacterCard = (db: CardDb, characterId: string): Uint8Array => {
    const character = db.findUnique(db.query.selectFrom("character").selectAll().where("id", "=", characterId));
    const avatar =
        character.avatarImageId === null
            ? undefined
            : db.findOne(db.query.selectFrom("image").selectAll().where("id", "=", character.avatarImageId));
    if (avatar?.mimeType !== "image/png") {
        throw new Error("Exporting needs a PNG avatar image to put the card in.");
    }
    const greetings = db.findAll(
        db.query.selectFrom("greeting").selectAll().where("characterId", "=", characterId).orderBy("position")
    );
    const card = cardFromCharacter({...character, greetings: greetings.map(greetingCardText)}, character.card);
    // The linked lore replaces whatever book the card came with, and a card whose lore was deleted loses it.
    const characterBook = characterBookFromDb(db, characterId);
    if (characterBook) {
        card.data.character_book = characterBook;
    } else {
        delete card.data.character_book;
    }
    return embedCardInPng(avatar.data, card);
};
