/** Ascending [pixels, tokens] points; sizes outside the ends take the end's tokens. */
const deepseekTokensByLongSide: [number, number][] = [
    [512, 186],
    [768, 384],
    [1024, 654],
    [1568, 996]
];

const interpolate = (points: [number, number][], x: number): number => {
    const [firstX, firstY] = points[0]!;
    if (x <= firstX) {
        return firstY;
    }
    for (let i = 1; i < points.length; i++) {
        const [x0, y0] = points[i - 1]!;
        const [x1, y1] = points[i]!;
        if (x <= x1) {
            return Math.round(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0));
        }
    }
    return points.at(-1)![1];
};

/**
 * Roughly how many prompt tokens an image costs, which differs a lot by model family. Providers only report the prompt
 * as a whole, so this is for showing the split in the context usage, not for anything that has to be right.
 */
export const estimateImageTokens = (modelId: string, width: number, height: number): number => {
    const id = modelId.toLowerCase();
    if (id.includes("gemma")) {
        // Gemma 3 and 4 encode every image to the same number of soft tokens whatever its size.
        return 256;
    }
    if (id.includes("claude")) {
        // Anthropic's published rule of thumb, after their own downscaling to a 1568px long side.
        const scale = Math.min(1, 1568 / Math.max(width, height));
        return Math.round((width * scale * height * scale) / 750);
    }
    if (id.includes("gpt") || id.startsWith("o")) {
        // OpenAI: a base charge plus one charge per 512px tile of the image scaled into 2048x2048 with a 768px short side.
        const scale = Math.min(1, 2048 / Math.max(width, height), 768 / Math.min(width, height));
        const tiles = Math.ceil((width * scale) / 512) * Math.ceil((height * scale) / 512);
        return 85 + 170 * tiles;
    }
    if (id.includes("deepseek")) {
        // DeepSeek 4.1's table by long side, which is flat up to 512px and capped from 1568px, with the stretches
        // between the listed sizes read as straight lines.
        return interpolate(deepseekTokensByLongSide, Math.max(width, height));
    }
    if (id.includes("qwen")) {
        // Qwen VL spends about a token per 28px patch, merged two by two.
        return Math.round((width * height) / (28 * 28 * 4));
    }
    return 500;
};
