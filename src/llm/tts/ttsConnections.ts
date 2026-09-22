import {compatibleTtsProvider, fauxTtsProvider} from "../connections.ts";

import type {ResolveTts} from "./ResolvedTts.ts";
import {resolveAudiocpp} from "./audiocpp.ts";
import {resolveFauxSpeech} from "./fauxSpeech.ts";
import {resolveOpenaiSpeech} from "./openaiSpeech.ts";

/** Turns a text-to-speech connection into the requests to make against it. */
export const resolveTts: ResolveTts = async (connection, signal) => {
    if (connection.type !== "tts") {
        throw new Error("The connection is not a text-to-speech connection.");
    }
    switch (connection.provider) {
        case "audiocpp":
            return resolveAudiocpp(connection, signal);
        case compatibleTtsProvider:
            return resolveOpenaiSpeech(connection);
        case fauxTtsProvider:
            return resolveFauxSpeech();
        default:
            throw new Error(`Unknown provider "${connection.provider}".`);
    }
};
