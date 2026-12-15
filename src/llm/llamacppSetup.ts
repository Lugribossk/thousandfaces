export const installCommand = (platform: "windows" | "unix"): string =>
    platform === "windows" ? "irm https://llama.app/install.ps1 | iex" : "curl -LsSf https://llama.app/install.sh | sh";

/** The renderer only sees the user agent, which is enough to tell the shells apart. */
export const currentPlatform = (): "windows" | "unix" => (navigator.userAgent.includes("Windows") ? "windows" : "unix");

/** A model to suggest for a range of GPU memory. */
export type ModelTier = {
    id: string;
    /** The memory range, as the dropdown shows it. */
    label: string;
    /** The Hugging Face repo and quantization as `llama serve -hf` takes them. */
    model: string;
    /** The short name the server lists the model under, which is what the model profile patterns match. */
    alias: string;
    /** Set explicitly since the default is the model's full training context, which would not fit. */
    contextTokens: number;
    /** Whether to speculate with the model's own draft head, which costs some memory and speeds up generation. */
    draft: boolean;
    /** Whether to keep the vision encoder in system memory to save GPU memory for the model itself. */
    visionOnCpu: boolean;
    /** What the user gets for it, shown next to the command. */
    note: string;
};

/**
 * All Gemma 4 in Unsloth's dynamic quants, sized from the GGUF file sizes plus the measured cache and buffer overhead
 * of the 31B at 32k tokens, see .claude/docs/llamacpp-setup-notes.md. The KV cache is quantized to 8 bits throughout.
 */
export const modelTiers: ModelTier[] = [
    {
        id: "6",
        label: "6 GB",
        model: "unsloth/gemma-4-E4B-it-GGUF:UD-Q4_K_XL",
        alias: "gemma-4-e4b",
        contextTokens: 16384,
        draft: false,
        visionOnCpu: true,
        note: "Gemma 4 E4B at 4 bits with 16k tokens of context."
    },
    {
        id: "8",
        label: "8 GB",
        model: "unsloth/gemma-4-12B-it-GGUF:UD-Q3_K_XL",
        alias: "gemma-4-12b",
        contextTokens: 16384,
        draft: false,
        visionOnCpu: true,
        note: "Gemma 4 12B at 3 bits with 16k tokens of context."
    },
    {
        id: "12",
        label: "12 GB",
        model: "unsloth/gemma-4-12B-it-GGUF:UD-Q4_K_XL",
        alias: "gemma-4-12b",
        contextTokens: 32768,
        draft: true,
        visionOnCpu: true,
        note: "Gemma 4 12B at 4 bits with 32k tokens of context."
    },
    {
        id: "16",
        label: "16 GB",
        model: "unsloth/gemma-4-12B-it-GGUF:UD-Q6_K_XL",
        alias: "gemma-4-12b",
        contextTokens: 32768,
        draft: true,
        visionOnCpu: false,
        note: "Gemma 4 12B at 6 bits with 32k tokens of context."
    },
    {
        id: "24",
        label: "24 GB",
        model: "unsloth/gemma-4-31B-it-GGUF:UD-Q4_K_XL",
        alias: "gemma-4-31b",
        contextTokens: 32768,
        draft: true,
        visionOnCpu: true,
        note: "Gemma 4 31B at 4 bits with 32k tokens of context."
    },
    {
        id: "32",
        label: "32 GB",
        model: "unsloth/gemma-4-31B-it-GGUF:UD-Q6_K_XL",
        alias: "gemma-4-31b",
        contextTokens: 32768,
        draft: true,
        visionOnCpu: false,
        note: "Gemma 4 31B at 6 bits with 32k tokens of context."
    }
];

/** The port llama.cpp says it will move to, and one nobody else squats on. The setup probes it. */
const port = 9931;

/** Where the server the app starts listens. */
export const managedBaseUrl = `http://localhost:${port}`;

/**
 * The origin of one of the app's pages, like "app://renderer". Not `URL.origin`, which is "null" for the app scheme in
 * Node.
 */
export const pageOrigin = (pageUrl: string): string => {
    const {protocol, host} = new URL(pageUrl);
    return `${protocol}//${host}`;
};

/**
 * The arguments that download the model on first run and serve it. Sampling is left to the app, which sends the model
 * profile's parameters with every request, and thinking is toggled per request too.
 */
export const serveArgs = (tier: ModelTier, appOrigin: string): string[] =>
    [
        ["-hf", tier.model],
        ["--alias", tier.alias],
        ["--port", String(port)],
        // Only the app's pages may ask. Without it the server warns at startup that it is open to every web page. The
        // value "localhost" means the server's own UI only from b12977, which answers the app with 403.
        ["--cors-origins", appOrigin],
        // Every layer on the GPU: the automatic choice sometimes leaves some on the CPU, which is quietly slow.
        ["-ngl", "999"],
        ["-c", String(tier.contextTokens)],
        ["-ctk", "q8_0", "-ctv", "q8_0"],
        ["-fa", "on"],
        // One user needs one slot. The default of 4 takes 1.3 GB more with the draft model, which pushed the 31B on a
        // 24 GB card into shared memory and down to 1 token per second.
        ["--parallel", "1"],
        tier.draft ? ["--spec-type", "draft-mtp", "--spec-draft-n-max", "2"] : [],
        tier.visionOnCpu ? ["--no-mmproj-offload", "--image-max-tokens", "512"] : []
    ].flat();

/** The command for the user to run with the llama that llama.app installs. */
export const serveCommand = (tier: ModelTier): string =>
    ["llama", "serve", ...serveArgs(tier, pageOrigin(window.location.href))].join(" ");

/**
 * The largest tier that fits the memory, or undefined when not even the smallest does. Rounded since cards report a
 * little less than their size, like 24564 MiB for 24 GB.
 */
export const tierForMemory = (memoryMiB: number): ModelTier | undefined =>
    modelTiers.findLast(tier => Number(tier.id) <= Math.round(memoryMiB / 1024));
