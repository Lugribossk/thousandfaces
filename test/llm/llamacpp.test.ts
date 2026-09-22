import {afterEach, describe, expect, it, vi} from "vitest";

import {llamacppServer} from "../../src/llm/llamacpp.ts";

const stubListing = (data: unknown[]) => vi.stubGlobal("fetch", () => Promise.resolve(Response.json({data})));

describe("llamacppServer.probe", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("reports the loaded model with its context size and alias", async () => {
        stubListing([{id: "unsloth/gemma-4-12b-it-GGUF:Q4_K_XL", aliases: ["gemma-4-12b"], meta: {n_ctx: 32768}}]);

        const offered = await llamacppServer.probe("http://localhost:9931");

        expect(offered).toEqual([
            {
                id: "unsloth/gemma-4-12b-it-GGUF:Q4_K_XL",
                alias: "gemma-4-12b",
                contextWindow: 32768,
                vision: undefined,
                thinking: undefined
            }
        ]);
    });

    it("rejects an audio.cpp listing, which says what each model does", async () => {
        stubListing([{id: "omnivoice", task: "tts", mode: "offline"}]);

        await expect(llamacppServer.probe("http://localhost:8080")).rejects.toThrow("other than llama.cpp");
    });

    it("rejects an empty listing", async () => {
        stubListing([]);

        await expect(llamacppServer.probe("http://localhost:9931")).rejects.toThrow("no model");
    });
});
