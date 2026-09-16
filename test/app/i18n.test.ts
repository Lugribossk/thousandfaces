import {describe, expect, it} from "vitest";

import {systemLanguage} from "../../src/app/i18n.ts";

const locales = import.meta.glob<Record<string, unknown>>("../../src/locales/*.json", {eager: true, import: "default"});

/** i18next's CLDR plural suffixes, which languages have different sets of. */
const pluralSuffix = /_(zero|one|two|few|many|other)$/;

/** The dotted paths of every leaf with the plural suffixes taken off, so nesting differences show up too. */
const keysOf = (node: Record<string, unknown>, prefix = ""): string[] => [
    ...new Set(
        Object.entries(node).flatMap(([key, value]) =>
            typeof value === "object" && value !== null
                ? keysOf(value as Record<string, unknown>, `${prefix}${key}.`)
                : [`${prefix}${key.replace(pluralSuffix, "")}`]
        )
    )
];

describe("locales", () => {
    const english = Object.entries(locales).find(([file]) => file.endsWith("/en.json"))![1];

    it("all have exactly the keys of the English file, whatever plural forms their language has", () => {
        for (const [file, translation] of Object.entries(locales)) {
            expect(keysOf(translation).sort(), file).toEqual(keysOf(english).sort());
        }
    });
});

describe("systemLanguage", () => {
    it("falls back to English for a language without a file", () => {
        Object.defineProperty(navigator, "language", {value: "tlh-Latn", configurable: true});
        expect(systemLanguage()).toBe("en");
    });
});
