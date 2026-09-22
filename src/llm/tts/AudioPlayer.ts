/** A clip handed to the player, in two stages so the next clip can be queued as soon as this one is on the clock. */
export type Playback = {
    /** Resolves once the clip is decoded and scheduled. Rejects when it cannot be played, e.g. the bytes are not audio. */
    scheduled: Promise<void>;
    /** Resolves when the clip has played to its end, was stopped, or could not be played. Never rejects. */
    ended: Promise<void>;
};

/** What the Tts plays through, so tests can stand in for the browser's audio. */
export type Player = {
    /** From 0 to 1.5, boosted above 1. */
    setVolume: (volume: number) => void;
    /** Plays the WAV right after whatever is already queued. */
    play: (wav: Uint8Array) => Playback;
    /** Stops what is playing and drops what is queued, including clips still being decoded, ending them all. */
    stop: () => void;
};

type Playing = {source: AudioBufferSourceNode; done: () => void};

/**
 * Plays clips back to back through Web Audio, with one gain node as the volume. Clips are scheduled on the context's
 * clock right after the previous one, so sentences that arrive while the earlier ones play join without a gap. Above a
 * volume of 1 the gain would clip at full scale, so a compressor set up as a limiter then sits behind it and holds the
 * peaks back instead.
 */
export class AudioPlayer implements Player {
    private context: AudioContext | undefined;
    private gain: GainNode | undefined;
    private limiter: DynamicsCompressorNode | undefined;
    private volume = 1;
    /** Whether the gain currently feeds the limiter rather than the output directly. Undefined until first connected. */
    private boosted: boolean | undefined;
    /** When the last queued clip ends on the context's clock. */
    private nextStartTime = 0;
    private readonly playing = new Set<Playing>();
    /** Bumped by stop(), so a clip that was still decoding when it was called is dropped instead of started. */
    private generation = 0;

    setVolume(volume: number): void {
        this.volume = volume;
        if (this.context && this.gain && this.limiter) {
            this.gain.gain.value = volume;
            this.route(this.context, this.gain, this.limiter);
        }
    }

    /** Only a boosted volume goes through the limiter. Rewired only when that changes, since rewiring can click. */
    private route(context: AudioContext, gain: GainNode, limiter: DynamicsCompressorNode): void {
        const boosted = this.volume > 1;
        if (boosted === this.boosted) {
            return;
        }
        gain.disconnect();
        gain.connect(boosted ? limiter : context.destination);
        this.boosted = boosted;
    }

    play(wav: Uint8Array): Playback {
        let done!: () => void;
        const ended = new Promise<void>(resolve => {
            done = resolve;
        });
        const scheduled = this.schedule(wav, this.generation, done);
        // A clip that cannot be played is over as far as the queue is concerned.
        scheduled.catch(done);
        return {scheduled, ended};
    }

    private async schedule(wav: Uint8Array, generation: number, done: () => void): Promise<void> {
        const {context, gain} = this.ensureContext();
        if (context.state === "suspended") {
            await context.resume();
        }
        // decodeAudioData takes over the buffer, so it gets a copy rather than the cached bytes.
        const buffer = await context.decodeAudioData(wav.slice().buffer);
        if (generation !== this.generation) {
            done();
            return;
        }
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        const startAt = Math.max(context.currentTime, this.nextStartTime);
        this.nextStartTime = startAt + buffer.duration;
        const entry: Playing = {source, done};
        this.playing.add(entry);
        source.onended = () => {
            this.playing.delete(entry);
            done();
        };
        source.start(startAt);
    }

    stop(): void {
        this.generation++;
        for (const entry of this.playing) {
            entry.source.onended = null;
            entry.source.stop();
            entry.done();
        }
        this.playing.clear();
        this.nextStartTime = 0;
    }

    /** Made on first use, since a context created before the user has interacted with the page starts suspended. */
    private ensureContext(): {context: AudioContext; gain: GainNode} {
        if (!this.context || !this.gain) {
            this.context = new AudioContext();
            this.gain = this.context.createGain();
            this.gain.gain.value = this.volume;
            // A hard knee and high ratio a few dB under full scale, reacting fast, is what makes a compressor a limiter.
            this.limiter = this.context.createDynamicsCompressor();
            this.limiter.threshold.value = -6;
            this.limiter.knee.value = 0;
            this.limiter.ratio.value = 20;
            this.limiter.attack.value = 0.002;
            this.limiter.release.value = 0.1;
            this.limiter.connect(this.context.destination);
            this.route(this.context, this.gain, this.limiter);
        }
        return {context: this.context, gain: this.gain};
    }
}
