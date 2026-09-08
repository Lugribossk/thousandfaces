import {describe, expect, it} from "vitest";

import {resolveMacros} from "../../src/prompt/macros.ts";

const names = {char: "Perseus", user: "Bo"};

describe("resolveMacros", () => {
    it("replaces the character and user macros", () => {
        expect(resolveMacros("{{char}} greets {{user}}.", names)).toBe("Perseus greets Bo.");
    });

    it("ignores case and inner spacing", () => {
        expect(resolveMacros("{{Char}} and {{ USER }}", names)).toBe("Perseus and Bo");
    });

    it("leaves other macros alone", () => {
        expect(resolveMacros("{{random:a,b}} {{original}}", names)).toBe("{{random:a,b}} {{original}}");
    });
});
