import fs from "node:fs";
import path from "node:path";

import {describe, expect, it} from "vitest";

import {builtinThemes, parseThemeFile} from "../../../src/ui/theme/themeDefinition.ts";

const dark = builtinThemes[0]!;

describe("parseThemeFile", () => {
    it("accepts the built-in themes as they would be exported", () => {
        for (const theme of builtinThemes) {
            expect(parseThemeFile(JSON.parse(JSON.stringify(theme)))).toEqual(theme);
        }
    });

    it("accepts the example theme file with its $schema line", () => {
        const example = JSON.parse(
            fs.readFileSync(path.join(import.meta.dirname, "../../../assets/themes/sepia.json"), "utf8")
        );

        const parsed = parseThemeFile(example);

        expect(parsed.name).toBe("Sepia");
        expect(parsed.typography?.fontFamily).toContain("Georgia");
        expect(parsed.shape?.borderRadius).toBe(2);
        expect("$schema" in parsed).toBe(false);
    });

    it("drops unknown fields", () => {
        const parsed = parseThemeFile({...dark, extra: true, palette: {...dark.palette, tertiary: "#123456"}});

        expect("extra" in parsed).toBe(false);
        expect("tertiary" in parsed.palette).toBe(false);
    });

    it("accepts a font list and refuses one that could carry another declaration", () => {
        const withFont = (font: string) => () => parseThemeFile({...dark, typography: {fontFamily: font}});

        expect(withFont('"Times New Roman", Georgia, serif')()).toMatchObject({
            typography: {fontFamily: '"Times New Roman", Georgia, serif'}
        });
        expect(withFont("serif; background-image: url(https://example.com/pixel.png)")).toThrow(
            "typography.fontFamily"
        );
        expect(withFont("serif} body {display: none")).toThrow("typography.fontFamily");
        expect(() => parseThemeFile({...dark, typography: {headingFontFamily: "serif</style><script>"}})).toThrow(
            "typography.headingFontFamily"
        );
    });

    it("says what is wrong where", () => {
        expect(() => parseThemeFile("nope")).toThrow("The theme file");
        expect(() => parseThemeFile({...dark, name: ""})).toThrow("name");
        expect(() => parseThemeFile({...dark, mode: "dim"})).toThrow("mode");
        expect(() => parseThemeFile({...dark, palette: {...dark.palette, divider: "red"}})).toThrow("palette.divider");
        expect(() => parseThemeFile({...dark, palette: {...dark.palette, primary: {main: "#000000"}}})).toThrow(
            "palette.primary"
        );
        expect(() => parseThemeFile({...dark, shape: {borderRadius: 100}})).toThrow("shape.borderRadius");
    });
});
