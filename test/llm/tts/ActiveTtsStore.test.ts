import {beforeEach, describe, expect, it} from "vitest";

import type {Database} from "../../../src/db/Database.ts";
import {ActiveTtsStore} from "../../../src/llm/tts/ActiveTtsStore.ts";
import type {ResolvedTts, ResolveTts} from "../../../src/llm/tts/ResolvedTts.ts";
import {createTestDatabase} from "../../support/utils.tsx";

const resolved: ResolvedTts = {modelId: "omnivoice", voices: ["default"], synthesize: async () => new Uint8Array()};

describe("ActiveTtsStore", () => {
    let db: Database;
    let connectionId: string;

    beforeEach(async () => {
        db = await createTestDatabase();
        ({id: connectionId} = db.run(
            db.query
                .insertInto("connection")
                .values({name: "Speech", type: "tts", provider: "audiocpp", baseUrl: "http://x"})
                .returning("id")
        ));
        db.run(db.query.updateTable("setting").set({activeTtsConnectionId: connectionId}).where("id", "=", 1));
    });

    it("resolves once for several callers, and one caller's abort does not fail the others", async () => {
        let resolutions = 0;
        let finish: (() => void) | undefined;
        const resolveTts: ResolveTts = () =>
            new Promise(resolve => {
                resolutions++;
                finish = () => resolve(resolved);
            });
        const store = new ActiveTtsStore(db, resolveTts);
        const first = new AbortController();
        const second = new AbortController();

        const firstResult = store.resolveActive(first.signal);
        const secondResult = store.resolveActive(second.signal);
        first.abort(new Error("Stopped."));
        await expect(firstResult).rejects.toThrow("Stopped.");
        finish!();

        expect((await secondResult).resolved).toBe(resolved);
        expect(resolutions).toBe(1);
    });

    it("tells the components when the active connection changes, before anything was resolved", () => {
        const store = new ActiveTtsStore(db, async () => resolved);
        let notified = 0;
        store.subscribe(() => notified++);

        db.run(db.query.updateTable("setting").set({volume: 0.5}).where("id", "=", 1));
        expect(notified).toBe(0);

        db.run(db.query.updateTable("setting").set({activeTtsConnectionId: null}).where("id", "=", 1));
        expect(notified).toBe(1);
        expect(store.connection()).toBeUndefined();
    });

    it("rejects without an active connection", async () => {
        db.run(db.query.updateTable("setting").set({activeTtsConnectionId: null}).where("id", "=", 1));
        const store = new ActiveTtsStore(db, async () => resolved);

        await expect(store.resolveActive(new AbortController().signal)).rejects.toThrow("No active");
    });
});
