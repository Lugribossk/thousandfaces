import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    fetchGreetingImages,
    findGreetingImage,
    greetingCardText,
    plainGreetings,
    replaceGreetings
} from "../../src/characters/greetings.ts";
import type {Database} from "../../src/db/Database.ts";
import {createPng, createWebpHeader} from "../support/testImages.ts";
import {createTestDatabase} from "../support/utils.tsx";

const url = "https://example.com/hongxiu/interview.webp";

describe("findGreetingImage", () => {
    it("takes a markdown image out of the text along with the tags that only wrapped it", () => {
        const found = findGreetingImage(
            `<center>\n![Sitting at the table.](${url})\n</center>\nAs usual, she is late.`
        );

        expect(found).toEqual({alt: "Sitting at the table.", url, content: "As usual, she is late."});
    });

    it("reads img tags and leaves other text where it is", () => {
        const found = findGreetingImage(`Hello.\n\n<img src="${url}" alt="A wave" width="200">\n\nCome in.`);

        expect(found).toEqual({alt: "A wave", url, content: "Hello.\n\nCome in."});
    });

    it("ignores local and relative links and text without images", () => {
        expect(findGreetingImage("![local](./scene.png) Hello.")).toBeUndefined();
        expect(findGreetingImage("A [link](https://example.com) is not an image.")).toBeUndefined();
    });
});

describe("with a database", () => {
    let db: Database;
    let characterId: string;

    beforeEach(async () => {
        db = await createTestDatabase();
        characterId = db.run(db.query.insertInto("character").values({name: "Hongxiu", prompt: ""}).returning("id")).id;
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    const greetings = () =>
        db.findAll(
            db.query.selectFrom("greeting").selectAll().where("characterId", "=", characterId).orderBy("position")
        );

    const stubFetch = (respond: (url: string) => Response) => {
        const fetchMock = vi.fn((input: string) => Promise.resolve(respond(input)));
        vi.stubGlobal("fetch", fetchMock);
        return fetchMock;
    };
    /** Node's Response takes web types, not Buffers. */
    const imageResponse = (bytes: Buffer) => new Response(new Uint8Array(bytes));

    it("replaces the greetings in order", () => {
        replaceGreetings(db, characterId, plainGreetings(["One", "Two"]));
        replaceGreetings(db, characterId, plainGreetings(["Three"]));

        expect(greetings()).toMatchObject([{position: 0, content: "Three", imageId: null, imageUrl: null}]);
    });

    it("downloads the linked image, stores it and strips the link from the greeting", async () => {
        replaceGreetings(db, characterId, plainGreetings([`![Interview.](${url})\n\nShe is late.`, "No picture."]));
        const fetchMock = stubFetch(() => imageResponse(createWebpHeader(640, 480, "lossy")));

        await fetchGreetingImages(db, characterId);

        expect(fetchMock).toHaveBeenCalledExactlyOnceWith(url);
        const [first, second] = greetings();
        expect(first).toMatchObject({content: "She is late.", imageAlt: "Interview.", imageUrl: url});
        expect(second).toMatchObject({content: "No picture.", imageId: null});
        const image = db.findUnique(db.query.selectFrom("image").selectAll().where("id", "=", first!.imageId!));
        expect(image).toMatchObject({mimeType: "image/webp", width: 640, height: 480});
        expect(greetingCardText(first!)).toBe(`![Interview.](${url})\n\nShe is late.`);
    });

    it("leaves the greeting as it is when the download fails or is not an image", async () => {
        replaceGreetings(
            db,
            characterId,
            plainGreetings([`![Gone.](${url})\n\nText.`, "![Page.](https://example.com/page.html)\n\nMore."])
        );
        stubFetch(requested =>
            requested === url ? new Response("Not found", {status: 404}) : new Response("<html></html>")
        );

        await fetchGreetingImages(db, characterId);

        expect(greetings()).toMatchObject([
            {content: `![Gone.](${url})\n\nText.`, imageId: null, imageUrl: null},
            {content: "![Page.](https://example.com/page.html)\n\nMore.", imageId: null, imageUrl: null}
        ]);
        expect(db.findAll(db.query.selectFrom("image").selectAll())).toEqual([]);
    });

    it("does not fetch an address on the user's own machine or network", async () => {
        const local = [
            "http://localhost:8080/scene.png",
            "http://127.0.0.1/scene.png",
            // The octal form of 127.0.0.1, which URL normalizes before the address is looked at.
            "http://0177.0.0.1/scene.png",
            "http://192.168.1.10/scene.png",
            "http://169.254.169.254/scene.png",
            "http://[::1]/scene.png",
            "http://printer.local/scene.png"
        ];
        replaceGreetings(db, characterId, plainGreetings(local.map(address => `![Scene.](${address})`)));
        const fetchMock = stubFetch(() => imageResponse(createPng(4, 4)));

        await fetchGreetingImages(db, characterId);

        expect(fetchMock).not.toHaveBeenCalled();
        expect(greetings().map(greeting => greeting.imageId)).toEqual(local.map(() => null));
    });

    it("refuses a response larger than images are allowed to be, by header and by what arrives", async () => {
        const tooLarge = "https://example.com/huge.png";
        const lying = "https://example.com/lying.png";
        replaceGreetings(db, characterId, plainGreetings([`![Huge.](${tooLarge})`, `![Lying.](${lying})`]));
        // Both are images a greeting would take if they were not oversized: one that is, and one that claims to be.
        stubFetch(requested =>
            requested === tooLarge
                ? imageResponse(Buffer.concat([createPng(4, 4), Buffer.alloc(32 * 1024 * 1024)]))
                : new Response(new Uint8Array(createPng(4, 4)), {
                      headers: {"content-length": String(32 * 1024 * 1024)}
                  })
        );

        await fetchGreetingImages(db, characterId);

        expect(greetings().map(greeting => greeting.imageId)).toEqual([null, null]);
        expect(db.findAll(db.query.selectFrom("image").selectAll())).toEqual([]);
    });

    it("drops the image when the greeting was rewritten while downloading", async () => {
        replaceGreetings(db, characterId, plainGreetings([`![Interview.](${url})`]));
        stubFetch(() => {
            replaceGreetings(db, characterId, plainGreetings(["Edited meanwhile."]));
            return imageResponse(createPng(4, 4));
        });

        await fetchGreetingImages(db, characterId);

        expect(greetings()).toMatchObject([{content: "Edited meanwhile.", imageId: null}]);
        expect(db.findAll(db.query.selectFrom("image").selectAll())).toEqual([]);
    });
});
