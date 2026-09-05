import {describe, expect, it} from "vitest";

import {readImageInfo} from "../../src/images/imageInfo.ts";
import {createJpegHeader, createPng} from "../support/testImages.ts";

describe("readImageInfo", () => {
    it("reads PNG dimensions and text chunks", () => {
        const png = createPng(12, 34, {text: {chara: "eyJuYW1lIjoiUGVyc2V1cyJ9", Comment: "hello"}});

        expect(readImageInfo(png)).toEqual({
            mimeType: "image/png",
            width: 12,
            height: 34,
            text: {chara: "eyJuYW1lIjoiUGVyc2V1cyJ9", Comment: "hello"}
        });
    });

    it("reads JPEG dimensions from the start-of-frame segment", () => {
        expect(readImageInfo(createJpegHeader(640, 480))).toEqual({
            mimeType: "image/jpeg",
            width: 640,
            height: 480,
            text: {}
        });
    });

    it("returns undefined for other data", () => {
        expect(readImageInfo(Buffer.from("GIF89a"))).toBeUndefined();
        expect(readImageInfo(Buffer.from([0xff, 0xd8, 0x00]))).toBeUndefined();
    });
});
