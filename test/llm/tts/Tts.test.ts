import {fauxProvider} from "@earendil-works/pi-ai";
import {beforeEach, describe, expect, it, vi} from "vitest";

import {dbNow} from "../../../src/data/timestamps.ts";
import type {Database} from "../../../src/db/Database.ts";
import {ActiveModelStore} from "../../../src/llm/ActiveModelStore.ts";
import {Llm} from "../../../src/llm/Llm.ts";
import {ActiveTtsStore} from "../../../src/llm/tts/ActiveTtsStore.ts";
import type {Playback, Player} from "../../../src/llm/tts/AudioPlayer.ts";
import type {ResolvedTts, ResolveTts, SpeechRequest} from "../../../src/llm/tts/ResolvedTts.ts";
import {Tts} from "../../../src/llm/tts/Tts.ts";
import {createTestDatabase} from "../../support/utils.tsx";

/** A clip the fake player holds until the test ends it, the way real audio takes time to play. */
type Held = {text: string; end: () => void};

/**
 * A player that schedules at once and keeps every clip playing until the test ends it, or ends them all on stop, so the
 * tests see what a real player does with clips queued ahead of the one playing.
 */
class FakePlayer implements Player {
    volume = 1;
    /** Every clip handed over, in order, by the text it spells out. */
    played: string[] = [];
    /** The clips not yet ended. */
    held: Held[] = [];
    stopped = 0;
    /** When set, the next clip is refused as unplayable. */
    failNext: Error | undefined;
    setVolume(volume: number) {
        this.volume = volume;
    }
    play(wav: Uint8Array): Playback {
        const text = new TextDecoder().decode(wav).replace(/^wav:/, "");
        this.played.push(text);
        if (this.failNext) {
            const error = this.failNext;
            this.failNext = undefined;
            return {scheduled: Promise.reject(error), ended: Promise.resolve()};
        }
        let end!: () => void;
        const ended = new Promise<void>(resolve => {
            end = resolve;
        });
        this.held.push({text, end});
        return {scheduled: Promise.resolve(), ended};
    }
    stop() {
        this.stopped++;
        for (const clip of this.held) {
            clip.end();
        }
        this.held = [];
    }
    /** Ends the clip that has played longest. */
    endNext() {
        this.held.shift()?.end();
    }
    endAll() {
        for (const clip of this.held.splice(0)) {
            clip.end();
        }
    }
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe("Tts", () => {
    let db: Database;
    let player: FakePlayer;
    let requests: SpeechRequest[];
    let synthesize: (request: SpeechRequest) => Promise<Uint8Array>;
    let tts: Tts;
    let llm: Llm;
    let characterId: string;
    let conversationId: string;

    /** Speech that spells out the text it was asked for, so the played clips can be checked. */
    const speech = (text: string) => new TextEncoder().encode(`wav:${text}`);

    beforeEach(async () => {
        db = await createTestDatabase();
        player = new FakePlayer();
        requests = [];
        synthesize = async request => speech(request.text);
        const resolveTts: ResolveTts = async (): Promise<ResolvedTts> => ({
            modelId: "omnivoice",
            voices: ["default", "description", "sample"],
            synthesize: request => {
                requests.push(request);
                return synthesize(request);
            }
        });
        const faux = fauxProvider();
        const {id: textConnection} = db.run(
            db.query.insertInto("connection").values({name: "Faux", provider: "faux"}).returning("id")
        );
        const {id: ttsConnection} = db.run(
            db.query
                .insertInto("connection")
                .values({name: "Speech", type: "tts", provider: "audiocpp", baseUrl: "http://x"})
                .returning("id")
        );
        db.run(
            db.query
                .updateTable("setting")
                .set({activeConnectionId: textConnection, activeTtsConnectionId: ttsConnection})
                .where("id", "=", 1)
        );
        ({id: characterId} = db.run(
            db.query
                .insertInto("character")
                .values({name: "Perseus", prompt: "p", voiceMode: "description", voiceInstructions: "male, elderly"})
                .returning("id")
        ));
        ({id: conversationId} = db.run(
            db.query
                .insertInto("conversation")
                .values({name: "c", prompt: "p", characterId, language: "fr", readAloud: 1})
                .returning("id")
        ));
        llm = new Llm(db, new ActiveModelStore(db, async () => ({provider: faux.provider, model: faux.getModel()})));
        tts = new Tts(db, new ActiveTtsStore(db, resolveTts), llm, player);
    });

    const insertReply = (content: string | null, completed: boolean): string =>
        db.run(
            db.query
                .insertInto("message")
                .values({
                    conversationId,
                    role: "assistant",
                    parentId: null,
                    content,
                    completedAt: completed ? dbNow : null
                })
                .returning("id")
        ).id;

    /**
     * Tells the Tts about a generation of the message, the way the Llm's listeners would hear of it. The message is made
     * the conversation's active leaf like a reply in the foreground is, unless the test says otherwise.
     */
    const notifyGeneration = (messageId: string | undefined, {activate = true} = {}) => {
        if (messageId && activate) {
            db.run(
                db.query.updateTable("conversation").set({activeLeafId: messageId}).where("id", "=", conversationId)
            );
        }
        Object.defineProperty(llm, "generation", {
            value: messageId ? {conversationId, messageId} : undefined,
            configurable: true
        });
        for (const listener of (llm as unknown as {listeners: Set<() => void>}).listeners) {
            listener();
        }
    };

    it("speaks a finished message sentence by sentence in the character's voice and language", async () => {
        const messageId = insertReply('*He nods.* "We leave at dawn." (OOC: ok?) "Bring the shield!"', true);

        tts.speak(messageId);
        expect(tts.status).toEqual({messageId});
        await vi.waitFor(() => expect(player.played).toHaveLength(3));
        expect(tts.status).toEqual({messageId});
        player.endAll();
        await vi.waitFor(() => expect(tts.status).toBeUndefined());

        expect(requests.map(request => request.text)).toEqual([
            "He nods.",
            '"We leave at dawn."',
            '"Bring the shield!"'
        ]);
        expect(requests[0]).toMatchObject({
            language: "fr",
            voice: {kind: "description", instructions: "male, elderly"}
        });
        expect(new Set(requests.map(request => request.seed)).size).toBe(1);
        expect(player.played).toEqual(["He nods.", '"We leave at dawn."', '"Bring the shield!"']);
    });

    it("queues the clips ahead of the one playing, so they follow without a gap", async () => {
        const messageId = insertReply("One. Two. Three.", true);

        tts.speak(messageId);

        // All three are with the player while the first is still playing.
        await vi.waitFor(() => expect(player.held.map(clip => clip.text)).toEqual(["One.", "Two.", "Three."]));
    });

    it("follows a message as it streams in and finishes when it completes", async () => {
        const messageId = insertReply("The first", false);

        tts.speak(messageId);
        await flush();
        expect(requests).toHaveLength(0);

        db.run(db.query.updateTable("message").set({content: "The first one. The sec"}).where("id", "=", messageId));
        await vi.waitFor(() => expect(requests).toHaveLength(1));
        expect(tts.status).toEqual({messageId});

        db.run(
            db.query
                .updateTable("message")
                .set({content: "The first one. The second one", completedAt: dbNow})
                .where("id", "=", messageId)
        );
        await vi.waitFor(() => expect(player.played).toHaveLength(2));
        player.endAll();
        await vi.waitFor(() => expect(tts.status).toBeUndefined());
        expect(requests.map(request => request.text)).toEqual(["The first one.", "The second one"]);
    });

    it("answers a repeated message from the cache", async () => {
        const messageId = insertReply("Again and again.", true);

        tts.speak(messageId);
        await vi.waitFor(() => expect(player.played).toHaveLength(1));
        player.endAll();
        await vi.waitFor(() => expect(tts.status).toBeUndefined());
        tts.speak(messageId);
        await vi.waitFor(() => expect(player.played).toHaveLength(2));

        expect(requests).toHaveLength(1);
    });

    it("keeps the error on the message when the server fails, and forgets it on stop", async () => {
        synthesize = () => Promise.reject(new Error("could not open WAV input"));
        const messageId = insertReply("This fails.", true);

        tts.speak(messageId);
        await vi.waitFor(() => expect(tts.status?.error).toBe("could not open WAV input"));
        expect(tts.status?.messageId).toBe(messageId);

        tts.stop();
        expect(tts.status).toBeUndefined();
    });

    it("shows the error when the server is not there, before any sentence is asked for", async () => {
        db.run(db.query.updateTable("setting").set({activeTtsConnectionId: null}).where("id", "=", 1));
        const messageId = insertReply("Still", false);

        tts.speak(messageId);

        await vi.waitFor(() => expect(tts.status?.error).toContain("No active text-to-speech connection"));
    });

    it("fails the reading when a clip cannot be played, and can read again afterwards", async () => {
        player.failNext = new Error("Unable to decode audio data");
        const failing = insertReply("Broken.", true);
        tts.speak(failing);
        await vi.waitFor(() => expect(tts.status?.error).toBe("Unable to decode audio data"));

        const fine = insertReply("Fine.", true);
        tts.speak(fine);
        await vi.waitFor(() => expect(player.played).toEqual(["Broken.", "Fine."]));
        player.endAll();
        await vi.waitFor(() => expect(tts.status).toBeUndefined());
    });

    it("drops the clips queued ahead when stopped", async () => {
        const messageId = insertReply("One. Two. Three.", true);
        tts.speak(messageId);
        await vi.waitFor(() => expect(player.held).toHaveLength(3));

        tts.stop();
        await flush();

        expect(player.stopped).toBeGreaterThan(0);
        expect(player.held).toHaveLength(0);
        expect(tts.status).toBeUndefined();
        expect(player.played).toHaveLength(3);
    });

    it("does not queue a clip fetched for a reading that was stopped meanwhile", async () => {
        let release: (() => void) | undefined;
        synthesize = request =>
            new Promise(resolve => {
                release = () => resolve(speech(request.text));
            });
        const messageId = insertReply("One. Two.", true);

        tts.speak(messageId);
        await vi.waitFor(() => expect(release).toBeDefined());
        tts.stop();
        release!();
        await flush();

        expect(player.played).toHaveLength(0);
        expect(requests).toHaveLength(1);
    });

    it("plays another message in place of the one being read, not after it", async () => {
        const first = insertReply("One. Two. Three.", true);
        const second = insertReply("Other.", true);
        tts.speak(first);
        await vi.waitFor(() => expect(player.held).toHaveLength(3));

        tts.speak(second);
        await vi.waitFor(() => expect(player.played).toHaveLength(4));

        expect(player.held.map(clip => clip.text)).toEqual(["Other."]);
        expect(tts.status).toEqual({messageId: second});
    });

    it("follows the volume setting", () => {
        db.run(db.query.updateTable("setting").set({volume: 0.25}).where("id", "=", 1));

        expect(player.volume).toBe(0.25);
    });

    it("reads a new reply on its own when the conversation says so, and not when it is off", async () => {
        const messageId = insertReply("Read me.", true);

        notifyGeneration(messageId);
        await vi.waitFor(() => expect(requests).toHaveLength(1));

        db.run(db.query.updateTable("conversation").set({readAloud: 0}).where("id", "=", conversationId));
        tts.stop();
        notifyGeneration(undefined);
        notifyGeneration(messageId);
        await flush();
        expect(requests).toHaveLength(1);
    });

    it("leaves a take generated in the background unread", async () => {
        const shown = insertReply("Shown.", true);
        const background = insertReply("Hidden.", true);
        notifyGeneration(shown);
        await vi.waitFor(() => expect(player.played).toEqual(["Shown."]));
        player.endAll();
        await vi.waitFor(() => expect(tts.status).toBeUndefined());
        notifyGeneration(undefined);

        notifyGeneration(background, {activate: false});
        await flush();

        expect(player.played).toEqual(["Shown."]);
    });

    it("goes on after what was already read when a reply is continued", async () => {
        const messageId = insertReply("First one. Second one. Third", true);
        notifyGeneration(messageId);
        await vi.waitFor(() => expect(player.played).toHaveLength(3));
        player.endAll();
        await vi.waitFor(() => expect(tts.status).toBeUndefined());
        notifyGeneration(undefined);

        // The continuation finishes the third sentence, which is read whole, and adds a fourth.
        db.run(
            db.query
                .updateTable("message")
                .set({content: "First one. Second one. Third one. Fourth.", completedAt: null})
                .where("id", "=", messageId)
        );
        notifyGeneration(messageId);
        db.run(db.query.updateTable("message").set({completedAt: dbNow}).where("id", "=", messageId));
        await vi.waitFor(() => expect(player.played).toHaveLength(5));

        expect(player.played.slice(3)).toEqual(["Third one.", "Fourth."]);
    });

    it("reads a continuation while the earlier reading is still playing, from the sentence being heard", async () => {
        const messageId = insertReply("First one. Second one. Third one.", true);
        notifyGeneration(messageId);
        await vi.waitFor(() => expect(player.held).toHaveLength(3));
        // The first has been heard, the second is playing when the user continues the reply.
        player.endNext();
        await flush();
        notifyGeneration(undefined);

        db.run(
            db.query
                .updateTable("message")
                .set({content: "First one. Second one. Third one. Fourth.", completedAt: null})
                .where("id", "=", messageId)
        );
        notifyGeneration(messageId);
        db.run(db.query.updateTable("message").set({completedAt: dbNow}).where("id", "=", messageId));
        await vi.waitFor(() => expect(player.played).toHaveLength(6));

        expect(player.played.slice(3)).toEqual(["Second one.", "Third one.", "Fourth."]);
        expect(tts.status).toEqual({messageId});
    });

    it("does not skip what was queued but never heard before a stop", async () => {
        const messageId = insertReply("First one. Second one.", true);
        notifyGeneration(messageId);
        await vi.waitFor(() => expect(player.held).toHaveLength(2));
        player.endNext();
        await flush();
        tts.stop();
        notifyGeneration(undefined);

        db.run(
            db.query
                .updateTable("message")
                .set({content: "First one. Second one. Third one.", completedAt: null})
                .where("id", "=", messageId)
        );
        notifyGeneration(messageId);
        db.run(db.query.updateTable("message").set({completedAt: dbNow}).where("id", "=", messageId));
        await vi.waitFor(() => expect(player.played).toHaveLength(4));

        expect(player.played.slice(2)).toEqual(["Second one.", "Third one."]);
    });
});
