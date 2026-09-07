/** A quarter of the characters: a rough estimate, good enough to compare parts and watch a budget. */
export const estimateTextTokens = (text: string): number => Math.ceil(text.length / 4);
