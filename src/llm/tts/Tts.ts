import {getLogger} from "../../app/logging.ts";
import {errorMessage} from "../../data/errors.ts";
import type {Database} from "../../db/Database.ts";
import type {Llm} from "../Llm.ts";

import type {ActiveTtsStore} from "./ActiveTtsStore.ts";
import {AudioPlayer, type Playback, type Player} from "./AudioPlayer.ts";
import type {ResolvedTts, Voice} from "./ResolvedTts.ts";
import {characterVoice} from "./characterVoice.ts";
import {messageSeed, speechLanguage} from "./speechRequest.ts";
import {spokenText, splitSentences} from "./spokenText.ts";

const log = getLogger("tts");

/** How much speech to keep so a message plays again without asking the server, at about 48 kB per second of speech. */
const cacheLimitBytes = 50 * 1024 * 1024;

/** Which message is being read, with the reason when reading it failed and stopped. */
export type TtsStatus = {messageId: string; error?: string};

/** Everything a request needs beyond the sentence, resolved once when a reading starts. */
type Prepared = {
    resolved: ResolvedTts;
    voice: Voice;
    /** What tells this speech from the same sentence in another voice, model or connection in the cache. */
    cacheKey: string;
    language: string | undefined;
    seed: number;
};

/** One message being read: what has been queued so far and how to stop following it. */
type Reading = {
    messageId: string;
    abort: AbortController;
    /** Stops following the message row. Undefined once it is complete. */
    unsubscribe: (() => void) | undefined;
    request: Promise<Prepared>;
    /** The sentences already heard in an earlier reading of the message, to go on after them. */
    resumeAfter: string[];
    /** The sentences of the text queued so far, in order. */
    sentences: string[];
    /** How many of them have finished playing. Clips play in order, so these are the first ones. */
    played: number;
    /** The sentences waiting for the server, in order. */
    backlog: string[];
    /** Whether the server is being asked for a sentence right now. */
    requesting: boolean;
    /** Sentences handed to the player that have not finished playing. */
    playing: number;
    /** Whether the message is complete, so the reading ends when the queue drains. */
    final: boolean;
    startedAt: number;
};

/**
 * Reads replies aloud with the active text-to-speech connection: a message is followed as it streams in and every
 * sentence is asked for as soon as it is complete, so the speech starts a few seconds into a reply and keeps up with it.
 * Only one message is read at a time. Components observe the state through useTts().
 */
export class Tts {
    readonly activeTts: ActiveTtsStore;
    private readonly db: Database;
    private readonly llm: Llm;
    private readonly player: Player;
    private readonly listeners = new Set<() => void>();
    private current: TtsStatus | undefined;
    private reading: Reading | undefined;
    /** What the last reading was heard through, so a continued reply goes on from there instead of starting over. */
    private lastRead: {messageId: string; sentences: string[]} | undefined;
    /** Speech by connection, voice, message and sentence, oldest first, so it can be evicted from the front. */
    private readonly cache = new Map<string, Uint8Array>();
    private cacheBytes = 0;
    /** Clips are queued on the player one after the other, each once the one before is on the clock. */
    private playChain: Promise<void> = Promise.resolve();

    constructor(db: Database, activeTts: ActiveTtsStore, llm: Llm, player: Player = new AudioPlayer()) {
        this.db = db;
        this.activeTts = activeTts;
        this.llm = llm;
        this.player = player;
        this.player.setVolume(this.volume());
        db.tableChanges.subscribe(["setting"], () => this.player.setVolume(this.volume()));
        llm.subscribe(() => this.onGenerationChange());
    }

    /** The message being read, or the one whose reading failed, until the next one starts or it is stopped. */
    get status(): TtsStatus | undefined {
        return this.current;
    }

    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    /** Reads the message aloud from the start, following it if it is still being generated. Replaces any other reading. */
    speak(messageId: string): void {
        this.stop();
        this.follow(messageId, []);
    }

    /** Stops reading and playing, and clears a shown error. */
    stop(): void {
        this.endReading();
        this.player.stop();
        this.setStatus(undefined);
    }

    /**
     * Speaks a fixed text in a voice right away, for auditioning a voice in the editor. Not cached, and not shown as a
     * reading. Rejects with the server's reason or when it cannot be played.
     */
    async preview(text: string, language: string, voice: Voice, signal: AbortSignal): Promise<void> {
        const {resolved} = await this.activeTts.resolveActive(signal);
        const wav = await resolved.synthesize({text, language: speechLanguage(language), voice, seed: 1}, signal);
        const playback = this.play(wav);
        await playback.scheduled;
        await playback.ended;
    }

    /** Plays a WAV in place of whatever is being read, for hearing the phrase a connection test got back. */
    play(wav: Uint8Array): Playback {
        this.stop();
        return this.player.play(wav);
    }

    /**
     * A new reply starts being read when its conversation says so and there is a connection to read it with. A reply
     * being continued goes on after what was already heard of it, whether that reading is over or still playing out.
     */
    private onGenerationChange(): void {
        const generation = this.llm.generation;
        if (!generation) {
            return;
        }
        // The reading of a message still being followed sees the continuation on its own.
        if (this.reading?.messageId === generation.messageId && !this.reading.final) {
            return;
        }
        const {readAloud, activeLeafId} = this.db.findUnique(
            this.db.query
                .selectFrom("conversation")
                .select(["readAloud", "activeLeafId"])
                .where("id", "=", generation.conversationId)
        );
        // A take generated in the background stays off screen, so it is not read out over the one being shown.
        if (readAloud !== 1 || activeLeafId !== generation.messageId || !this.activeTts.connection()) {
            return;
        }
        // Stopping first records what the current reading got through, when it is the same message.
        this.stop();
        const resumeAfter = this.lastRead?.messageId === generation.messageId ? this.lastRead.sentences : [];
        this.follow(generation.messageId, resumeAfter);
    }

    private follow(messageId: string, resumeAfter: string[]): void {
        const abort = new AbortController();
        const reading: Reading = {
            messageId,
            abort,
            unsubscribe: undefined,
            request: this.prepare(messageId, abort.signal),
            resumeAfter,
            sentences: [],
            played: 0,
            backlog: [],
            requesting: false,
            playing: 0,
            final: false,
            startedAt: Date.now()
        };
        // A server that cannot be reached shows up here, before any sentence is complete and asks for it.
        reading.request.catch((error: unknown) => this.fail(reading, error));
        this.reading = reading;
        this.setStatus({messageId});
        reading.unsubscribe = this.db.tableChanges.subscribe(["message"], () => this.tick(reading));
        this.tick(reading);
    }

    /** Resolves the connection and the voice, language and seed for the message, which do not change while it is read. */
    private async prepare(messageId: string, signal: AbortSignal): Promise<Prepared> {
        const message = this.db.findUnique(
            this.db.query
                .selectFrom("message")
                .innerJoin("conversation", "conversation.id", "message.conversationId")
                .select(["conversation.characterId", "conversation.language"])
                .where("message.id", "=", messageId)
        );
        const {connection, resolved} = await this.activeTts.resolveActive(signal);
        const wanted = characterVoice(this.db, message.characterId);
        const voice: Voice = resolved.voices.includes(wanted.kind) ? wanted : {kind: "default"};
        return {
            resolved,
            voice,
            // The connection's voice name too, since the OpenAI provider takes it from the row rather than the Voice.
            cacheKey: [connection.id, resolved.modelId, connection.voice ?? "", voiceKey(voice), messageId].join("\n"),
            language: speechLanguage(message.language),
            seed: messageSeed(messageId)
        };
    }

    /** Queues the sentences of the message that are complete and not yet queued, and ends the reading when it is done. */
    private tick(reading: Reading): void {
        if (this.reading !== reading) {
            return;
        }
        const message = this.db.findOne(
            this.db.query.selectFrom("message").select(["content", "completedAt"]).where("id", "=", reading.messageId)
        );
        if (!message) {
            this.stop();
            return;
        }
        reading.final = message.completedAt !== null;
        const sentences = splitSentences(spokenText(message.content ?? ""), reading.final);
        if (reading.sentences.length === 0 && reading.resumeAfter.length > 0) {
            // A continuation may finish the last sentence heard before, which then differs and is read again whole.
            reading.sentences = sentences.slice(0, commonPrefixLength(sentences, reading.resumeAfter));
            reading.played = reading.sentences.length;
            reading.resumeAfter = [];
        }
        const added = sentences.slice(reading.sentences.length);
        reading.backlog.push(...added);
        reading.sentences.push(...added);
        if (reading.final) {
            reading.unsubscribe?.();
            reading.unsubscribe = undefined;
        }
        void this.pump(reading);
        this.checkDone(reading);
    }

    /** Asks the server for the backlog one sentence at a time, since it serializes requests anyway, and queues each clip. */
    private async pump(reading: Reading): Promise<void> {
        if (reading.requesting) {
            return;
        }
        reading.requesting = true;
        try {
            while (this.reading === reading && reading.backlog.length > 0) {
                const sentence = reading.backlog.shift()!;
                const wav = await this.fetchSentence(reading, sentence);
                if (this.reading !== reading) {
                    return;
                }
                this.queueClip(reading, wav);
            }
        } catch (error) {
            this.fail(reading, error);
        } finally {
            reading.requesting = false;
            this.checkDone(reading);
        }
    }

    /**
     * Hands the clip to the player once the one before it is on the clock, so they play without gaps while a stop in
     * between still drops it. A clip that cannot be played fails the reading like a server error would.
     */
    private queueClip(reading: Reading, wav: Uint8Array): void {
        reading.playing++;
        this.playChain = this.playChain
            .then(async () => {
                if (this.reading !== reading) {
                    reading.playing--;
                    return;
                }
                const playback = this.player.play(wav);
                try {
                    await playback.scheduled;
                } catch (error) {
                    // Before the clip counts as ended, so the reading fails rather than finishing as if it had played.
                    this.fail(reading, error);
                }
                void playback.ended.then(() => {
                    reading.playing--;
                    reading.played++;
                    this.checkDone(reading);
                });
            })
            .catch((error: unknown) => this.fail(reading, error));
    }

    private async fetchSentence(reading: Reading, sentence: string): Promise<Uint8Array> {
        const request = await reading.request;
        const key = `${request.cacheKey}\n${sentence}`;
        const cached = this.cache.get(key);
        if (cached) {
            return cached;
        }
        const wav = await request.resolved.synthesize(
            {text: sentence, language: request.language, voice: request.voice, seed: request.seed},
            reading.abort.signal
        );
        this.remember(key, wav);
        return wav;
    }

    private remember(key: string, wav: Uint8Array): void {
        this.cache.set(key, wav);
        this.cacheBytes += wav.length;
        for (const [oldest, bytes] of this.cache) {
            if (this.cacheBytes <= cacheLimitBytes) {
                break;
            }
            this.cache.delete(oldest);
            this.cacheBytes -= bytes.length;
        }
    }

    /** Ends the reading with the reason shown on the message, unless it is already over or was stopped on purpose. */
    private fail(reading: Reading, error: unknown): void {
        if (this.reading !== reading || reading.abort.signal.aborted) {
            return;
        }
        const message = errorMessage(error);
        log.warn("Reading message {messageId} failed", {messageId: reading.messageId});
        // The voice server's error text can be a whole page or repeat what it was asked to read.
        log.debug("Reading message {messageId} failed: {message}", {messageId: reading.messageId, message});
        this.activeTts.forget();
        this.endReading();
        this.player.stop();
        this.setStatus({messageId: reading.messageId, error: message});
    }

    /** Once the message is complete and everything queued has played, the reading is over. */
    private checkDone(reading: Reading): void {
        if (
            this.reading === reading &&
            reading.final &&
            reading.backlog.length === 0 &&
            !reading.requesting &&
            reading.playing === 0
        ) {
            log.info("Read message {messageId} in {seconds}s, {sentences} sentences", {
                messageId: reading.messageId,
                seconds: ((Date.now() - reading.startedAt) / 1000).toFixed(1),
                sentences: reading.sentences.length
            });
            this.endReading();
            this.setStatus(undefined);
        }
    }

    private endReading(): void {
        if (this.reading) {
            // Only what has been heard: a stopped reading may have had more queued, which is not to be skipped later.
            this.lastRead = {
                messageId: this.reading.messageId,
                sentences: this.reading.sentences.slice(0, this.reading.played)
            };
            this.reading.abort.abort();
            this.reading.unsubscribe?.();
            this.reading = undefined;
        }
    }

    private setStatus(status: TtsStatus | undefined): void {
        this.current = status;
        for (const listener of this.listeners) {
            listener();
        }
    }

    private volume(): number {
        return this.db.findUnique(this.db.query.selectFrom("setting").select("volume")).volume;
    }
}

/** What tells one voice's speech from another's in the cache, without the sample's bytes themselves. */
const voiceKey = (voice: Voice): string => {
    switch (voice.kind) {
        case "sample":
            return `sample:${voice.wav.length}:${voice.transcript}`;
        case "description":
            return `description:${voice.instructions}`;
        default:
            return "default";
    }
};

const commonPrefixLength = (a: string[], b: string[]): number => {
    let length = 0;
    while (length < a.length && length < b.length && a[length] === b[length]) {
        length++;
    }
    return length;
};
