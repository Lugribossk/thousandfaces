import {orderBy} from "es-toolkit";

/** Turns a glob with * and ? wildcards into a case-insensitive regex that has to match the whole model id. */
const globToRegExp = (pattern: string): RegExp => {
    const escaped = pattern
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*")
        .replace(/\?/g, ".");
    return new RegExp(`^${escaped}$`, "i");
};

/**
 * The profile whose pattern matches any of the names the model goes by, e.g. a llama.cpp alias and the full id. The
 * longest pattern wins as the most specific one, and between equally long ones the first in the settings page's order.
 */
export const matchModelProfile = <T extends {id: string; pattern: string; createdAt: string}>(
    profiles: T[],
    modelNames: string | string[]
): T | undefined => {
    const names = typeof modelNames === "string" ? [modelNames] : modelNames;
    const matching = profiles.filter(profile => {
        const pattern = globToRegExp(profile.pattern);
        return names.some(name => pattern.test(name));
    });
    return orderBy(
        matching,
        [profile => profile.pattern.length, profile => profile.createdAt, profile => profile.id],
        ["desc", "asc", "asc"]
    )[0];
};
