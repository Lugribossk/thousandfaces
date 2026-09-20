import {type LocalModel, type LocalServer, serverAsker, trimUrl} from "./localServer.ts";

/** What KoboldCpp says about itself. The flags are the modules it has loaded, plus whether it templates with jinja. */
type KoboldcppVersion = {
    result?: string;
    version?: string;
    /** Whether a text model is loaded at all, as opposed to only an image or speech model. */
    llm?: boolean;
    /** Whether a vision projector is loaded. */
    vision?: boolean;
    /** Whether the model's own chat template is used, which is what carries the thinking kwarg. */
    jinja?: boolean;
};

/**
 * Asks a KoboldCpp server about the one model it serves: its name, the context size the server was started with, and from
 * its own version whether images and separated thinking work. Rejects when something other than KoboldCpp answers.
 */
const probe = async (baseUrl: string, signal?: AbortSignal): Promise<LocalModel[]> => {
    const ask = serverAsker(baseUrl, "KoboldCpp", signal);
    const version = await ask<KoboldcppVersion>("/api/extra/version");
    if (version.result !== "KoboldCpp") {
        throw new Error(`Something other than KoboldCpp answered at ${trimUrl(baseUrl)}.`);
    }
    if (version.llm === false) {
        throw new Error("The server has no language model loaded.");
    }
    const [model, context] = await Promise.all([
        ask<{result?: string}>("/api/v1/model"),
        ask<{value?: number}>("/api/extra/true_max_context_length")
    ]);
    if (!model.result) {
        throw new Error("The server has no model.");
    }
    // It reports the model file prefixed with koboldcpp/, which no model profile pattern would be written for.
    const name = model.result.replace(/^koboldcpp\//, "");
    return [
        {
            id: model.result,
            alias: name === model.result ? undefined : name,
            contextWindow: context.value !== undefined && context.value > 0 ? context.value : undefined,
            vision: version.vision,
            // Without the model's own chat template the server cannot keep thinking out of the prose.
            thinking: version.jinja
        }
    ];
};

export const koboldcppServer: LocalServer = {
    label: "KoboldCpp",
    defaultUrls: ["http://localhost:5001"],
    hint:
        "Start koboldcpp with a model and it shows up here. It serves one model at a time, and only keeps thinking out " +
        "of the reply when it templates with jinja.",
    probe,
    // A trailing reasoning_content is rendered as a closed thought block, so the model starts a new one instead of
    // continuing it, see pi-ai-notes.md.
    features: {systemInHistory: true, thinkingPrefill: false}
};
