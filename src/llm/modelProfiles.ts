/** Turns a glob with * and ? wildcards into a case-insensitive regex that has to match the whole model id. */
const globToRegExp = (pattern: string): RegExp => {
    const escaped = pattern
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*")
        .replace(/\?/g, ".");
    return new RegExp(`^${escaped}$`, "i");
};

/** The profile whose pattern matches the model id. The longest pattern wins as the most specific one. */
export const matchModelProfile = <T extends {pattern: string}>(profiles: T[], modelId: string): T | undefined =>
    profiles
        .filter(profile => globToRegExp(profile.pattern).test(modelId))
        .sort((a, b) => b.pattern.length - a.pattern.length)[0];
