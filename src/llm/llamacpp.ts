import {type LocalModel, type LocalServer, serverAsker, trimUrl} from "./localServer.ts";

/** What llama.cpp's model listing looks like, in its single-model mode and its router mode. */
type LlamacppModelEntry = {
    id: string;
    aliases?: string[];
    /** Only for a loaded model, with the context size the server was started with. */
    meta?: {n_ctx?: number};
    /** Router mode: the launch arguments for the model, which is where the context size is before it is loaded. */
    status?: {value?: string; args?: string[]};
    architecture?: {input_modalities?: string[]};
    /** Not from llama.cpp: what audio.cpp lists a model as, e.g. "tts". */
    task?: string;
};

const toLocalModel = (entry: LlamacppModelEntry): LocalModel => {
    const args = entry.status?.args ?? [];
    const ctxSizeArg = Number(args[args.indexOf("--ctx-size") + 1]);
    const modalities = entry.architecture?.input_modalities;
    return {
        id: entry.id,
        alias: entry.aliases?.[0],
        contextWindow: entry.meta?.n_ctx ?? (ctxSizeArg > 0 ? ctxSizeArg : undefined),
        vision: modalities ? modalities.includes("image") : undefined,
        // The listing says nothing about thinking, and the chat template kwarg works whenever the model has one.
        thinking: undefined
    };
};

/**
 * Asks a llama.cpp server which models it offers: the one it was started with, or several in its router mode, which loads
 * them as they are requested. The context sizes come from the server too, so the user never configures them.
 */
const probe = async (baseUrl: string, signal?: AbortSignal): Promise<LocalModel[]> => {
    const ask = serverAsker(baseUrl, "llama.cpp", signal);
    const body = await ask<{data?: LlamacppModelEntry[]}>("/v1/models");
    // Other servers answer the same listing: audio.cpp says what each model does, which llama.cpp never does.
    if (body.data?.some(entry => entry.task !== undefined)) {
        throw new Error(`Something other than llama.cpp answered at ${trimUrl(baseUrl)}.`);
    }
    const models = (body.data ?? []).map(toLocalModel);
    if (models.length === 0) {
        throw new Error("The server has no model.");
    }
    return models;
};

export const llamacppServer: LocalServer = {
    label: "llama.cpp",
    /** Its long-standing default port and the one it is moving to. */
    defaultUrls: ["http://localhost:8080", "http://localhost:9931"],
    hint: "Start llama.cpp with llama serve or llama-server and it is listed here. A model with a vision projector can see images.",
    probe,
    // A trailing assistant message is rendered as an open turn and continued, thinking included, see pi-ai-notes.md.
    features: {systemInHistory: true, thinkingPrefill: true}
};
