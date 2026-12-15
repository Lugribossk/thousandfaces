import {describe, expect, it} from "vitest";

import {modelTiers, pageOrigin, serveArgs} from "../../src/llm/llamacppSetup.ts";

describe("pageOrigin", () => {
    it("gives the origin of a page from sources and of a packaged one", () => {
        expect(pageOrigin("http://localhost:5173/#/settings/connections")).toBe("http://localhost:5173");
        expect(pageOrigin("app://renderer/#/setup")).toBe("app://renderer");
    });
});

describe("serveArgs", () => {
    it("lets the app's origin through the server's CORS check", () => {
        const args = serveArgs(modelTiers[0]!, "app://renderer");
        expect(args[args.indexOf("--cors-origins") + 1]).toBe("app://renderer");
    });
});
