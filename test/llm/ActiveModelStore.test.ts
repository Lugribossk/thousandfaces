import {fauxProvider} from "@earendil-works/pi-ai";
import {beforeEach, describe, expect, it} from "vitest";

import type {Database} from "../../src/db/Database.ts";
import {ActiveModelStore} from "../../src/llm/ActiveModelStore.ts";
import type {ResolveModel} from "../../src/llm/ResolvedModel.ts";
import {createTestDatabase} from "../support/utils.tsx";

describe("ActiveModelStore", () => {
    let db: Database;
    let connectionId: string;
    const faux = fauxProvider();
    const resolveFaux: ResolveModel = async () => ({provider: faux.provider, model: faux.getModel()});

    beforeEach(async () => {
        db = await createTestDatabase();
        ({id: connectionId} = db.run(
            db.query.insertInto("connection").values({name: "Dummy", provider: "faux"}).returning("id")
        ));
        db.run(db.query.updateTable("setting").set({activeConnectionId: connectionId}).where("id", "=", 1));
    });

    it("exposes the active model's context window", async () => {
        const active = await new ActiveModelStore(db, resolveFaux).promise();

        expect(active).toMatchObject({modelId: faux.getModel().id, contextWindow: faux.getModel().contextWindow});
    });

    it("gives the error variant without an active connection", async () => {
        db.run(db.query.updateTable("setting").set({activeConnectionId: null}).where("id", "=", 1));

        const active = await new ActiveModelStore(db, resolveFaux).promise();

        expect(active.error).toContain("No active connection");
    });

    it("keeps the same promise until the model is forgotten, and tells the listeners", async () => {
        const store = new ActiveModelStore(db, resolveFaux);
        let notified = 0;
        store.subscribe(() => notified++);
        const before = store.promise();
        const versionBefore = store.version;

        expect(store.promise()).toBe(before);
        // A setting unrelated to the connection changes nothing.
        db.run(db.query.updateTable("setting").set({themeId: null}).where("id", "=", 1));
        expect(store.promise()).toBe(before);
        expect(notified).toBe(0);

        store.forget();
        expect(store.promise()).not.toBe(before);
        expect(store.version).toBeGreaterThan(versionBefore);
        expect(notified).toBe(1);
    });

    it("forgets the model when the active connection is swapped", async () => {
        const store = new ActiveModelStore(db, resolveFaux);
        let notified = 0;
        store.subscribe(() => notified++);
        const before = store.promise();
        const {id: other} = db.run(
            db.query.insertInto("connection").values({name: "Other", provider: "faux"}).returning("id")
        );

        db.run(db.query.updateTable("setting").set({activeConnectionId: other}).where("id", "=", 1));

        expect(notified).toBe(1);
        expect((await store.promise()).connection?.id).toBe(other);
        expect(store.promise()).not.toBe(before);
    });
});
