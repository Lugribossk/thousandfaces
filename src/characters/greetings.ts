import {getLogger} from "../app/logging.ts";
import {concatBytes} from "../data/bytes.ts";
import {errorMessage} from "../data/errors.ts";
import type {Database} from "../db/Database.ts";
import type {DB} from "../db/schema.ts";
import {readImageInfo} from "../images/imageInfo.ts";

const log = getLogger("characters");

type GreetingDb = Database<Pick<DB, "greeting" | "image">>;

/** A greeting as the edit page and import hold it before it is written. */
export type GreetingFields = {
    content: string;
    imageId: string | null;
    imageAlt: string;
    imageUrl: string | null;
};

/** Greetings that are just text, as they come from a card or the character creator. */
export const plainGreetings = (contents: string[]): GreetingFields[] =>
    contents.map(content => ({content, imageId: null, imageAlt: "", imageUrl: null}));

/** Replaces the character's greetings with these, in order. Nothing refers to a greeting by id, so rewriting is safe. */
export const replaceGreetings = (db: GreetingDb, characterId: string, greetings: GreetingFields[]): void => {
    using tx = db.transaction();
    db.run(db.query.deleteFrom("greeting").where("characterId", "=", characterId));
    if (greetings.length > 0) {
        db.run(
            db.query
                .insertInto("greeting")
                .values(greetings.map((greeting, position) => ({...greeting, characterId, position})))
        );
    }
    tx.commit();
};

/** The greeting's text as a card holds it, with the image link written back at the top. */
export const greetingCardText = ({content, imageAlt, imageUrl}: GreetingFields): string =>
    imageUrl ? `![${imageAlt}](${imageUrl})\n\n${content}` : content;

const markdownImage = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)(?:\s+"[^"]*")?\)/;
const htmlImage = /<img\b[^>]*\bsrc=["'](https?:\/\/[^"']+)["'][^>]*>/i;
const htmlAlt = /\balt=["']([^"']*)["']/i;
/** Layout tags cards wrap the image in, which are left empty when the image goes. */
const emptyWrapper = /<(center|div|p|span)\b[^>]*>\s*<\/\1>/gi;

type GreetingImage = {
    alt: string;
    url: string;
    /** The greeting without the image link, and without the tags that only wrapped it. */
    content: string;
};

/** The first remote image linked in the greeting, as markdown or an img tag. */
export const findGreetingImage = (content: string): GreetingImage | undefined => {
    const markdown = markdownImage.exec(content);
    const html = htmlImage.exec(content);
    let match: RegExpExecArray;
    let alt: string;
    let url: string;
    if (markdown && (!html || markdown.index < html.index)) {
        match = markdown;
        alt = markdown[1]!;
        url = markdown[2]!;
    } else if (html) {
        match = html;
        alt = htmlAlt.exec(html[0])?.[1] ?? "";
        url = html[1]!;
    } else {
        return undefined;
    }
    const stripped = (content.slice(0, match.index) + content.slice(match.index + match[0].length))
        .replace(emptyWrapper, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    return {alt: alt.trim(), url, content: stripped};
};

/** No greeting illustration is this big, and a card must not be able to fill the disk with one response. */
const maxImageBytes = 16 * 1024 * 1024;

/**
 * Whether the host is the machine itself or something on the network around it. A card is a file from a stranger, so a
 * link to an internal address would turn importing one into a probe of the user's own network. Only the literal address
 * is checked, since the renderer cannot resolve names: a name that points at an internal address still gets through.
 */
const isPrivateHostname = (hostname: string): boolean => {
    if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
        return true;
    }
    // IPv6 keeps the brackets it is written in: the loopback address and the unique-local and link-local ranges.
    if (hostname.startsWith("[")) {
        return hostname === "[::1]" || /^\[(?:f[cd]|fe[89ab])/.test(hostname);
    }
    // URL has already normalized the octal, hex and short forms of an IPv4 address into four decimal octets.
    const octets = hostname.split(".").map(Number);
    if (octets.length !== 4 || octets.some(octet => !Number.isInteger(octet))) {
        return false;
    }
    const [first, second] = octets as [number, number, number, number];
    return (
        first === 0 ||
        first === 127 ||
        first === 10 ||
        (first === 169 && second === 254) ||
        (first === 172 && second >= 16 && second <= 31) ||
        (first === 192 && second === 168)
    );
};

/** The image at the URL, refusing an address on the user's own machine or network and a response over the size limit. */
const downloadImage = async (url: string): Promise<Uint8Array> => {
    if (isPrivateHostname(new URL(url).hostname)) {
        throw new Error("The address is on the local machine or network.");
    }
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }
    // A missing length reads as 0 here, and a wrong one is caught by counting the body as it arrives anyway.
    if (Number(response.headers.get("content-length")) > maxImageBytes) {
        throw new Error(`Images larger than ${maxImageBytes} bytes are not fetched.`);
    }
    const reader = response.body?.getReader();
    if (!reader) {
        return new Uint8Array();
    }
    const parts: Uint8Array[] = [];
    let receivedBytes = 0;
    for (;;) {
        const {done, value} = await reader.read();
        if (done) {
            return concatBytes(parts);
        }
        receivedBytes += value.length;
        if (receivedBytes > maxImageBytes) {
            await reader.cancel();
            throw new Error(`Images larger than ${maxImageBytes} bytes are not fetched.`);
        }
        parts.push(value);
    }
};

/**
 * Downloads the image each of the character's greetings links to, which cards in the wild put at the top of the text as
 * a picture of the scene, and stores it on the greeting with the link taken out of the text. A greeting whose download
 * fails keeps its text as it is, so nothing is lost. Separate from the import since it is the only part that needs the
 * network, and the character is usable before it finishes.
 */
export const fetchGreetingImages = async (db: GreetingDb, characterId: string): Promise<void> => {
    const greetings = db.findAll(
        db.query
            .selectFrom("greeting")
            .select(["id", "content"])
            .where("characterId", "=", characterId)
            .where("imageUrl", "is", null)
    );
    for (const greeting of greetings) {
        const found = findGreetingImage(greeting.content);
        if (!found) {
            continue;
        }
        try {
            const data = await downloadImage(found.url);
            const info = readImageInfo(data);
            if (!info) {
                throw new Error("Not a PNG, JPEG or WebP image.");
            }
            using tx = db.transaction();
            const {id: imageId} = db.run(
                db.query
                    .insertInto("image")
                    .values({mimeType: info.mimeType, width: info.width, height: info.height, data})
                    .returning("id")
            );
            // The greeting may have been rewritten meanwhile, in which case the image has nothing to belong to.
            const updated = db.run(
                db.query
                    .updateTable("greeting")
                    .set({content: found.content, imageId, imageAlt: found.alt, imageUrl: found.url})
                    .where("id", "=", greeting.id)
            );
            if (updated.numUpdatedRows === 0n) {
                db.run(db.query.deleteFrom("image").where("id", "=", imageId));
            }
            tx.commit();
            log.debug("Stored the {mimeType} image linked in a greeting from {url}", {
                mimeType: info.mimeType,
                ...found
            });
        } catch (error) {
            log.debug("Could not fetch the image linked in a greeting from {url}: {error}", {
                url: found.url,
                error: errorMessage(error)
            });
        }
    }
};
