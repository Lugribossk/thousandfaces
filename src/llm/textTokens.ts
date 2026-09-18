/** What English prose comes to on most tokenizers, used until a model's own ratio has been measured. */
export const defaultCharsPerToken = 4;

/** Anything outside this range is a broken measurement, e.g. a server that reports a truncated prompt. */
const minCharsPerToken = 1.5;
const maxCharsPerToken = 8;

/** Prompts smaller than this are mostly chat template overhead and would skew the ratio. */
const minCalibrationTokens = 500;

/** How much the newest measurement weighs once enough have been taken; the first few count for more. */
const calibrationWeight = 0.2;

/** How many tokens the text costs at the given ratio: a rough estimate, good enough to compare parts and watch a budget. */
export const estimateTextTokens = (text: string, charsPerToken = defaultCharsPerToken): number =>
    Math.ceil(text.length / charsPerToken);

/**
 * Rounds to thousands above that, e.g. 12.3k, since the exact count changes on every reply. Multiples of 1024 divide by
 * that instead, so a 32768 token context window reads 32k like people refer to it, while 200000 stays 200k.
 */
export const formatTokens = (tokens: number): string => {
    if (tokens < 1000) {
        return String(tokens);
    }
    const thousand = tokens % 1024 === 0 ? 1024 : 1000;
    return `${(tokens / thousand).toFixed(tokens < 10000 ? 1 : 0)}k`;
};

export type Calibration = {charsPerToken: number; samples: number};

/**
 * Folds a measured prompt into the running ratio: how many characters of text the provider counted as how many tokens.
 * Returns the calibration unchanged when the measurement is too small or implausible to learn from.
 */
export const calibrateCharsPerToken = (
    previous: Calibration | undefined,
    measured: {chars: number; tokens: number}
): Calibration | undefined => {
    if (measured.tokens < minCalibrationTokens) {
        return previous;
    }
    const ratio = measured.chars / measured.tokens;
    if (ratio < minCharsPerToken || ratio > maxCharsPerToken) {
        return previous;
    }
    if (!previous) {
        return {charsPerToken: ratio, samples: 1};
    }
    const weight = Math.max(calibrationWeight, 1 / (previous.samples + 1));
    return {
        charsPerToken: previous.charsPerToken * (1 - weight) + ratio * weight,
        samples: previous.samples + 1
    };
};
