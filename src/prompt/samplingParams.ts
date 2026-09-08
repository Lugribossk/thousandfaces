/**
 * The sampling parameters a profile or conversation stores as JSON, as the object passed through to the provider, or
 * undefined when there are none. Throws when the text is not a JSON object, which the settings show as a field error and
 * a generation as its failure.
 */
export const parseSamplingParams = (json: string | null): Record<string, unknown> | undefined => {
    if (json === null || json.trim() === "") {
        return undefined;
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(json);
    } catch {
        throw new Error("The sampling parameters are not valid JSON.");
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("The sampling parameters must be a JSON object.");
    }
    return parsed as Record<string, unknown>;
};
