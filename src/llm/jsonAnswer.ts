/**
 * Reading JSON objects out of a model's answer, which may wrap them in fences or prose, hand back a bare array or a single
 * object instead of the requested wrapper, or be cut off partway through.
 */

export type JsonRecord = Record<string, unknown>;

/**
 * The objects in the answer that pass the check: from a {"<key>": [...]} wrapper, a bare array, a single object, or, when
 * the JSON is not complete, every complete object that can be salvaged from it.
 */
export const parseObjects = (answer: string, isWanted: (record: JsonRecord) => boolean): JsonRecord[] => {
    // Whichever bracket comes first is the outer structure: a bare array starts with [ before any object's {.
    const objectAt = answer.indexOf("{");
    const arrayAt = answer.indexOf("[");
    const arrayFirst = arrayAt !== -1 && (objectAt === -1 || arrayAt < objectAt);
    const outer = arrayFirst ? sliceBalanced(answer, "[", "]") : sliceBalanced(answer, "{", "}");
    if (outer !== undefined) {
        const parsed = tryParse(outer);
        if (Array.isArray(parsed)) {
            return records(parsed, isWanted);
        }
        if (parsed) {
            if (isWanted(parsed)) {
                return [parsed];
            }
            const wrapped = Object.values(parsed).find(value => Array.isArray(value));
            if (wrapped) {
                return records(wrapped, isWanted);
            }
        }
    }
    return salvageObjects(answer, isWanted);
};

const records = (items: unknown[], isWanted: (record: JsonRecord) => boolean): JsonRecord[] =>
    items.filter(
        (item): item is JsonRecord => typeof item === "object" && item !== null && isWanted(item as JsonRecord)
    );

const tryParse = (json: string): JsonRecord | unknown[] | undefined => {
    try {
        const parsed: unknown = JSON.parse(json);
        return typeof parsed === "object" && parsed !== null ? (parsed as JsonRecord | unknown[]) : undefined;
    } catch {
        return undefined;
    }
};

/**
 * The text from the first opening bracket to its matching close, skipping brackets inside strings. Undefined when the
 * bracket is never closed, as in a cut-off reply.
 */
const sliceBalanced = (text: string, open: string, close: string): string | undefined => {
    const start = text.indexOf(open);
    if (start === -1) {
        return undefined;
    }
    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
        const char = text[i];
        if (inString) {
            if (char === "\\") {
                i++;
            } else if (char === '"') {
                inString = false;
            }
        } else if (char === '"') {
            inString = true;
        } else if (char === open) {
            depth++;
        } else if (char === close) {
            depth--;
            if (depth === 0) {
                return text.slice(start, i + 1);
            }
        }
    }
    return undefined;
};

/** Every complete wanted object in the text, for replies cut off partway through an array of them. */
const salvageObjects = (text: string, isWanted: (record: JsonRecord) => boolean): JsonRecord[] => {
    const objects: JsonRecord[] = [];
    let rest = text;
    for (let guard = 0; guard < 50; guard++) {
        const start = rest.indexOf("{");
        if (start === -1) {
            break;
        }
        const slice = sliceBalanced(rest.slice(start), "{", "}");
        const parsed = slice === undefined ? undefined : tryParse(slice);
        if (slice !== undefined && parsed && !Array.isArray(parsed) && isWanted(parsed)) {
            objects.push(parsed);
            rest = rest.slice(start + slice.length);
        } else {
            // The wrapper object, an unclosed one or something malformed: step inside it rather than past it.
            rest = rest.slice(start + 1);
        }
    }
    return objects;
};

/** The field as a trimmed string, or empty when it is missing or not a string. */
export const textField = (record: JsonRecord, field: string): string =>
    typeof record[field] === "string" ? (record[field] as string).trim() : "";

/** The field as the non-empty strings in it, or nothing when it is missing or not an array. */
export const textListField = (record: JsonRecord, field: string): string[] =>
    Array.isArray(record[field])
        ? (record[field] as unknown[])
              .filter((item): item is string => typeof item === "string")
              .map(item => item.trim())
              .filter(item => item !== "")
        : [];
