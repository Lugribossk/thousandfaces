import {describe, expect, it} from "vitest";

import {alpha, createTheme, darken, darkPalette, lightPalette} from "../../../src/ui/theme/theme.ts";

describe("alpha", () => {
    it("sets the alpha channel on every supported color format", () => {
        expect(alpha("#3b82f6", 0.5)).toBe("rgba(59, 130, 246, 0.5)");
        expect(alpha("#fff", 0.2)).toBe("rgba(255, 255, 255, 0.2)");
        expect(alpha("rgb(1, 2, 3)", 0.1)).toBe("rgba(1, 2, 3, 0.1)");
        expect(alpha("rgba(1, 2, 3, 0.9)", 0.1)).toBe("rgba(1, 2, 3, 0.1)");
    });

    it("rejects unsupported formats", () => {
        expect(() => alpha("red", 0.5)).toThrow();
    });
});

describe("darken", () => {
    it("scales every channel towards black", () => {
        expect(darken("#ff8000", 0.5)).toBe("rgb(128, 64, 0)");
        expect(darken("rgb(10, 20, 30)", 0)).toBe("rgb(10, 20, 30)");
        expect(darken("#ffffff", 1)).toBe("rgb(0, 0, 0)");
    });
});

describe("createTheme", () => {
    it("defaults to the dark palette", () => {
        expect(createTheme().palette).toEqual(darkPalette);
    });

    it("deep merges overrides onto the defaults without touching them", () => {
        const theme = createTheme({
            palette: {primary: {main: "#123456"}, text: {secondary: "#abcdef"}},
            shape: {borderRadius: 0},
            typography: {h1: {fontSize: 40}}
        });

        expect(theme.palette.primary).toEqual({...darkPalette.primary, main: "#123456"});
        expect(theme.palette.background).toEqual(darkPalette.background);
        expect(theme.shape.borderRadius).toBe(0);
        expect(theme.typography.h1).toEqual({...createTheme().typography.h1, fontSize: 40});
        // Derived from the overridden palette.
        expect(theme.typography.caption.color).toBe("#abcdef");
        expect(darkPalette.primary.main).not.toBe("#123456");
    });

    it("switches mode from a whole palette", () => {
        expect(createTheme({palette: lightPalette}).palette).toEqual(lightPalette);
    });
});
