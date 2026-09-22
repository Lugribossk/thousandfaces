import type {TFunction} from "i18next";

import {compatibleProvider, compatibleTtsProvider, fauxTtsProvider, providerLabel} from "../../llm/connections.ts";

/** The providers named by a description rather than a product name, which is what needs translating. */
const translatedNames: Record<string, "compatible" | "compatibleTts" | "faux" | "fauxTts" | undefined> = {
    [compatibleProvider]: "compatible",
    [compatibleTtsProvider]: "compatibleTts",
    faux: "faux",
    [fauxTtsProvider]: "fauxTts"
};

/** A provider's name for the settings: translated for the generic ones, otherwise the product's own name. */
export const providerName = (provider: string, t: TFunction): string => {
    const key = translatedNames[provider];
    return key ? t(`setup.providerNames.${key}`) : providerLabel(provider);
};
