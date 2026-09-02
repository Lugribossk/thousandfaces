import {describe, expect, it} from "vitest";

import {resolveSx} from "../../../src/ui/theme/sx.ts";
import {defaultThemes} from "../../../src/ui/theme/theme.ts";

describe("resolveSx", () => {
    it("expands spacing shorthands to pixels", () => {
        expect(resolveSx(defaultThemes.dark, {p: 1, px: 2, mt: 0.5, gap: 1})).toEqual({
            paddingTop: 8,
            paddingBottom: 8,
            paddingLeft: 16,
            paddingRight: 16,
            marginTop: 4,
            gap: 8
        });
    });

    it("lets a full name win over a shorthand", () => {
        expect(resolveSx(defaultThemes.dark, {paddingTop: 3, p: 1})).toMatchObject({paddingTop: 3, paddingLeft: 8});
    });

    it("resolves palette paths and passes literals through", () => {
        expect(
            resolveSx(defaultThemes.dark, {color: "primary.main", bgcolor: "divider", borderColor: "#123456"})
        ).toEqual({
            color: defaultThemes.dark.palette.primary.main,
            backgroundColor: defaultThemes.dark.palette.divider,
            borderColor: "#123456"
        });
        expect(resolveSx(defaultThemes.dark, {color: "not.a.path"})).toEqual({color: "not.a.path"});
    });

    it("resolves hover and active styles too", () => {
        expect(resolveSx(defaultThemes.dark, {hover: {bgcolor: "action.hover", p: 1}})).toEqual({
            hover: {
                backgroundColor: defaultThemes.dark.palette.action.hover,
                paddingTop: 8,
                paddingRight: 8,
                paddingBottom: 8,
                paddingLeft: 8
            }
        });
    });

    it("keeps every other property as is", () => {
        expect(resolveSx(defaultThemes.dark, {display: "flex", width: "100%", opacity: 0.5})).toEqual({
            display: "flex",
            width: "100%",
            opacity: 0.5
        });
    });
});
