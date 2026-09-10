import {afterEach, describe, expect, it, vi} from "vitest";

import {koboldcppServer} from "../../src/llm/koboldcpp.ts";

/** The endpoints the probe asks, as the server answers them, keyed by path. */
const answers = {
    "/api/extra/version": {result: "KoboldCpp", version: "1.120", llm: true, vision: true, jinja: true},
    "/api/v1/model": {result: "koboldcpp/gemma-4-31B-it-qat-UD-Q4_K_XL"},
    "/api/extra/true_max_context_length": {value: 32768}
};

const stubServer = (overrides: Partial<Record<keyof typeof answers, unknown>> = {}) =>
    vi.stubGlobal("fetch", (url: string) => {
        const path = new URL(url).pathname;
        const body = {...answers, ...overrides}[path as keyof typeof answers];
        if (body === undefined) {
            return Promise.resolve(new Response("Not found", {status: 404}));
        }
        return Promise.resolve(Response.json(body));
    });

describe("koboldcppServer.probe", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("reports the one model, its context size and what the server can do", async () => {
        stubServer();

        const offered = await koboldcppServer.probe("http://localhost:5001");

        expect(offered).toEqual([
            {
                id: "koboldcpp/gemma-4-31B-it-qat-UD-Q4_K_XL",
                alias: "gemma-4-31B-it-qat-UD-Q4_K_XL",
                contextWindow: 32768,
                vision: true,
                thinking: true
            }
        ]);
    });

    it("has no thinking without jinja templating, which is what carries the kwarg", async () => {
        stubServer({"/api/extra/version": {result: "KoboldCpp", llm: true, vision: false, jinja: false}});

        const [model] = await koboldcppServer.probe("http://localhost:5001");

        expect(model).toMatchObject({thinking: false, vision: false});
    });

    it("keeps a trailing slash and a model name without the prefix out of the way", async () => {
        stubServer({"/api/v1/model": {result: "mythomax-l2-13b.Q4_K_M.gguf"}});

        const [model] = await koboldcppServer.probe("http://localhost:5001/");

        expect(model).toMatchObject({id: "mythomax-l2-13b.Q4_K_M.gguf", alias: undefined});
    });

    it("rejects when something else answers", async () => {
        stubServer({"/api/extra/version": {result: "something else"}});

        await expect(koboldcppServer.probe("http://localhost:5001")).rejects.toThrow("other than KoboldCpp");
    });

    it("rejects when no language model is loaded", async () => {
        stubServer({"/api/extra/version": {result: "KoboldCpp", llm: false}});

        await expect(koboldcppServer.probe("http://localhost:5001")).rejects.toThrow("no language model");
    });

    it("rejects when the server is not there", async () => {
        vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));

        await expect(koboldcppServer.probe("http://localhost:5001")).rejects.toThrow(
            "No KoboldCpp server answered at http://localhost:5001."
        );
    });
});
