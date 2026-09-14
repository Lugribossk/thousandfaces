import {trackEntry, type TrackEntryOptions} from "../app/performanceTrack.ts";

const trackName = "LLM";

/**
 * The phases of one LLM text generation: resolving the model, building the prompt, waiting for the model to start answering,
 * streaming the rest and running tools. Lined up with the renders and the database track in the devtools performance window.
 */
export class GenerationProfile {
    private phaseStartedMs = performance.now();

    /** Ends the phase that has been running since the last call, or since the generation started, and records it. */
    phase(name: string, options?: TrackEntryOptions) {
        const ended = performance.now();
        trackEntry(trackName, name, this.phaseStartedMs, ended, {color: "secondary", ...options});
        this.phaseStartedMs = ended;
    }
}
