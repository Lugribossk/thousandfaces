import {InsertResult} from "kysely";
import {beforeEach, describe, expect, it, vi} from "vitest";

import {createDb, type DatabaseWrapper, migrateDb, TableChangeEmitter} from "../../src/db/db.ts";

describe("TableChangeEmitter", () => {
    let emitter: TableChangeEmitter;

    beforeEach(() => {
        emitter = new TableChangeEmitter();
    });

    it("notifies a subscriber when its table changes", () => {
        const listener = vi.fn();
        emitter.subscribe(["character"], listener);

        emitter.notify(["character"]);

        expect(listener).toHaveBeenCalledTimes(1);
    });

    it("does not notify a subscriber of other tables", () => {
        const listener = vi.fn();
        emitter.subscribe(["character"], listener);

        emitter.notify(["somethingElse"]);

        expect(listener).not.toHaveBeenCalled();
    });

    it("notifies a subscriber only once when several of its tables change together", () => {
        const listener = vi.fn();
        emitter.subscribe(["character"], listener);

        emitter.notify(["character", "character"]);

        expect(listener).toHaveBeenCalledTimes(1);
    });

    it("stops notifying after unsubscribing", () => {
        const listener = vi.fn();
        const unsubscribe = emitter.subscribe(["character"], listener);

        unsubscribe();
        emitter.notify(["character"]);

        expect(listener).not.toHaveBeenCalled();
    });

    it("increments the version of changed tables", () => {
        expect(emitter.version(["character"])).toBe(0);

        emitter.notify(["character"]);
        expect(emitter.version(["character"])).toBe(1);

        emitter.notify(["somethingElse"]);
        expect(emitter.version(["character"])).toBe(1);

        emitter.notify(["character"]);
        expect(emitter.version(["character"])).toBe(2);
    });
});

describe("TransactionScope transaction()", () => {
    let db: DatabaseWrapper;
    const count = (): number => (db.sqlite.prepare("SELECT count(*) AS n FROM t").get() as {n: number}).n;

    beforeEach(() => {
        db = createDb(":memory:");
        db.sqlite.exec("CREATE TABLE t (id INTEGER PRIMARY KEY)");
    });

    it("commits when commit() is called", () => {
        {
            using tx = db.transaction();
            db.sqlite.exec("INSERT INTO t (id) VALUES (1)");
            tx.commit();
        }
        expect(count()).toBe(1);
        expect(db.sqlite.isTransaction).toBe(false);
    });

    it("rolls back when commit() is not called", () => {
        {
            using _tx = db.transaction();
            db.sqlite.exec("INSERT INTO t (id) VALUES (1)");
        }
        expect(count()).toBe(0);
        expect(db.sqlite.isTransaction).toBe(false);
    });

    it("rolls back when the block throws", () => {
        expect(() => {
            using _tx = db.transaction();
            db.sqlite.exec("INSERT INTO t (id) VALUES (1)");
            throw new Error("boom");
        }).toThrow("boom");
        expect(count()).toBe(0);
        expect(db.sqlite.isTransaction).toBe(false);
    });

    it("nested scope uses a savepoint: inner rollback keeps outer work", () => {
        {
            using outer = db.transaction();
            db.sqlite.exec("INSERT INTO t (id) VALUES (1)");
            {
                using _inner = db.transaction();
                db.sqlite.exec("INSERT INTO t (id) VALUES (2)");
                // no commit → inner rolls back to its savepoint
            }
            outer.commit();
        }
        expect(count()).toBe(1);
        expect(db.sqlite.isTransaction).toBe(false);
    });

    it("nested scope commits release into the outer transaction", () => {
        {
            using outer = db.transaction();
            {
                using inner = db.transaction();
                db.sqlite.exec("INSERT INTO t (id) VALUES (1)");
                inner.commit();
            }
            outer.commit();
        }
        expect(count()).toBe(1);
    });
});

describe("DatabaseWrapper", () => {
    let db: DatabaseWrapper;

    beforeEach(async () => {
        db = createDb(":memory:");
        await migrateDb(db.query);
    });

    const insertAvatar = () =>
        db.run(
            db.query
                .insertInto("image")
                .values({data: Buffer.from("png"), width: 1, height: 1, mimeType: "image/png"})
                .returning("id")
        ).id;

    const characterValues = (name: string) => ({name, prompt: "A hero.", avatarImageId: insertAvatar()});

    const insertCharacter = (name: string) =>
        db.run(db.query.insertInto("character").values(characterValues(name)).returning(["id", "name", "createdAt"]));

    it("finds inserted rows with camelCase columns", () => {
        insertCharacter("Perseus");
        insertCharacter("Theseus");

        const rows = db.findAll(db.query.selectFrom("character").selectAll().orderBy("name"));

        expect(rows.map(r => r.name)).toEqual(["Perseus", "Theseus"]);
        expect(rows[0]!.createdAt).toBeTypeOf("string");
    });

    it("returns the inserted row when using returning()", () => {
        const row = insertCharacter("Perseus");

        expect(row.name).toBe("Perseus");
        expect(row.id).toBeTypeOf("string");
    });

    it("returns an InsertResult when not using returning()", () => {
        const result = db.run(db.query.insertInto("character").values(characterValues("Perseus")));

        expect(result).toBeInstanceOf(InsertResult);
        expect((result as unknown as InsertResult).numInsertedOrUpdatedRows).toBe(1n);
    });

    it("findOne returns the first row or undefined", () => {
        expect(db.findOne(db.query.selectFrom("character").selectAll())).toBeUndefined();

        insertCharacter("Perseus");
        expect(db.findOne(db.query.selectFrom("character").selectAll())?.name).toBe("Perseus");
    });

    it("findUnique throws unless there is exactly one row", () => {
        const query = db.query.selectFrom("character").selectAll();
        expect(() => db.findUnique(query)).toThrow("Not found");

        insertCharacter("Perseus");
        expect(db.findUnique(query).name).toBe("Perseus");

        insertCharacter("Theseus");
        expect(() => db.findUnique(query)).toThrow("Result was not unique");
    });

    it("tx rolls back all statements when the function throws", () => {
        expect(() =>
            db.tx(() => {
                insertCharacter("Perseus");
                throw new Error("boom");
            })()
        ).toThrow("boom");

        expect(db.findAll(db.query.selectFrom("character").selectAll())).toHaveLength(0);
    });

    describe("mutation notifications", () => {
        it("notifies on insert, update and delete but not on select", () => {
            const listener = vi.fn();
            db.tableChanges.subscribe(["character"], listener);

            insertCharacter("Perseus");
            expect(listener).toHaveBeenCalledTimes(1);

            db.run(db.query.updateTable("character").set({name: "Theseus"}).where("name", "=", "Perseus"));
            expect(listener).toHaveBeenCalledTimes(2);

            db.run(db.query.deleteFrom("character").where("name", "=", "Theseus"));
            expect(listener).toHaveBeenCalledTimes(3);

            db.findAll(db.query.selectFrom("character").selectAll());
            expect(listener).toHaveBeenCalledTimes(3);
        });

        it("notifies when mutating through an aliased table", () => {
            insertCharacter("Perseus");
            const listener = vi.fn();
            db.tableChanges.subscribe(["character"], listener);

            db.run(db.query.deleteFrom("character as c").where("c.name", "=", "Perseus"));

            expect(listener).toHaveBeenCalledTimes(1);
        });

        it("withTimings shares the same emitter as the original wrapper", () => {
            const listener = vi.fn();
            db.tableChanges.subscribe(["character"], listener);

            const timed = db.withTimings();
            timed.run(timed.query.insertInto("character").values(characterValues("Perseus")));

            expect(listener).toHaveBeenCalledTimes(1);
            expect(timed.getTimeSpent()).toBeGreaterThan(0);
        });
    });
});
