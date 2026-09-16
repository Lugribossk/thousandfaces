import i18next, {type ResourceLanguage} from "i18next";
import {initReactI18next} from "react-i18next";

// Every locale file is bundled up front, keyed by its file name, so adding a language is adding a file.
const locales = import.meta.glob<ResourceLanguage>("../locales/*.json", {eager: true, import: "default"});
const resources = Object.fromEntries(
    Object.entries(locales).map(([file, translation]) => [file.replace(/^.*\/(.*)\.json$/, "$1"), {translation}])
);

/** The codes of the bundled languages, in file name order. */
export const languages = Object.keys(resources).sort();

/** A language named in itself, so a user who cannot read the current one still finds theirs. */
export const languageName = (code: string): string =>
    new Intl.DisplayNames([code], {type: "language"}).of(code) ?? code;

/** The bundled language matching the system's, by its base tag so "en-US" finds "en", or English when none does. */
export const systemLanguage = (): string => {
    const base = new Intl.Locale(navigator.language).language;
    return languages.find(code => code === base) ?? "en";
};

/**
 * Sets up i18next with all bundled locales in the given language, falling back to English. Synchronous, so components
 * can render translated text right after this returns.
 */
export const configureI18n = (language: string): void => {
    void i18next.use(initReactI18next).init({
        resources: resources,
        lng: language,
        fallbackLng: "en",
        // React escapes on its own.
        interpolation: {escapeValue: false},
        // Resources are already loaded, so there is nothing to wait for.
        initAsync: false
    });
};
