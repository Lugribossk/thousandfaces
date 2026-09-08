/** A quarter of the characters: a rough estimate, good enough to compare parts and watch a budget. */
export const estimateTextTokens = (text: string): number => Math.ceil(text.length / 4);

/** Rounds to thousands above that, e.g. 12.3k, since the exact count changes on every reply. */
export const formatTokens = (tokens: number): string =>
    tokens < 1000 ? String(tokens) : `${(tokens / 1000).toFixed(tokens < 10000 ? 1 : 0)}k`;
