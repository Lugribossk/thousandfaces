import {InsertResult} from "kysely";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {createDatabase, type Database} from "../../src/db/Database.ts";
import {openSqlite} from "../../src/db/SqliteHandle.ts";
import {createTestDatabase} from "../support/utils.tsx";

describe("Database", () => {
    let db: Database;

    beforeEach(async () => {
        db = await createTestDatabase();
    });

    const insertAvatar = () =>
        db.run(
            db.query
                .insertInto("image")
                .values({data: Buffer.from("png"), width: 1, height: 1, mimeType: "image/png"})
                .returning("id")
        ).id;

    const characterValues = (name: string) => ({
        name,
        prompt: "A hero.",
        card: '{"spec": "chara_card_v2"}',
        avatarImageId: insertAvatar()
    });
    const parsedCard = {spec: "chara_card_v2"};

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
        expect(result.numInsertedOrUpdatedRows).toBe(1n);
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

    describe("JSON columns", () => {
        beforeEach(() => {
            insertCharacter("Perseus");
        });

        it("parses them when selecting everything", () => {
            expect(db.findUnique(db.query.selectFrom("character").selectAll()).card).toEqual(parsedCard);
        });

        it("parses them when selected by name, through an alias and from an aliased table", () => {
            const row = db.findUnique(
                db.query.selectFrom("character as c").select(["c.card", "c.card as other", "c.name"])
            );

            expect(row.card).toEqual(parsedCard);
            expect(row.other).toEqual(parsedCard);
            expect(row.name).toBe("Perseus");
        });

        it("parses them across a join when selecting all of one table", () => {
            const {id: characterId} = db.findUnique(db.query.selectFrom("character").select("id"));
            db.run(db.query.insertInto("conversation").values({characterId, name: "Talk", prompt: ""}));

            const row = db.findUnique(
                db.query
                    .selectFrom("conversation")
                    .innerJoin("character", "character.id", "conversation.characterId")
                    .selectAll("character")
                    .select("conversation.name as conversationName")
            );

            expect(row.card).toEqual(parsedCard);
            expect(row.conversationName).toBe("Talk");
        });

        it("leaves other columns alone", () => {
            const row = db.findUnique(db.query.selectFrom("character").select(["name", "prompt"]));

            expect(row).toEqual({name: "Perseus", prompt: "A hero."});
        });

        it("rejects invalid JSON instead of returning it", () => {
            db.run(db.query.updateTable("character").set({card: "not json"}));

            expect(() => db.findUnique(db.query.selectFrom("character").selectAll())).toThrow('Column "card"');
        });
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

        it("notifies subscribers of a table whose name is camelCased in the schema", () => {
            const listener = vi.fn();
            db.tableChanges.subscribe(["modelProfile"], listener);

            db.run(db.query.insertInto("modelProfile").values({name: "Gemma", pattern: "gemma*", roleplayPrompt: ""}));
            expect(listener).toHaveBeenCalledTimes(1);

            db.run(db.query.updateTable("modelProfile").set({pattern: "gemma-4*"}).where("name", "=", "Gemma"));
            expect(listener).toHaveBeenCalledTimes(2);

            db.run(db.query.deleteFrom("modelProfile").where("name", "=", "Gemma"));
            expect(listener).toHaveBeenCalledTimes(3);
        });

        it("notifies when mutating through an aliased table", () => {
            insertCharacter("Perseus");
            const listener = vi.fn();
            db.tableChanges.subscribe(["character"], listener);

            db.run(db.query.deleteFrom("character as c").where("c.name", "=", "Perseus"));

            expect(listener).toHaveBeenCalledTimes(1);
        });

        it("withProfiling shares the same emitter as the original wrapper", () => {
            const listener = vi.fn();
            db.tableChanges.subscribe(["character"], listener);

            const profiled = db.withProfiling();
            profiled.run(profiled.query.insertInto("character").values(characterValues("Perseus")));

            expect(listener).toHaveBeenCalledTimes(1);
        });
    });

    describe("withProfiling()", () => {
        afterEach(() => {
            vi.restoreAllMocks();
        });

        it("measures every query, and the change notification after a write", () => {
            const measure = vi.spyOn(performance, "measure");
            const profiled = db.withProfiling();

            // The avatar image goes in through the unprofiled db, so only these two queries are measured.
            profiled.run(profiled.query.insertInto("character").values(characterValues("Perseus")));
            profiled.findAll(profiled.query.selectFrom("character").selectAll());

            expect(measure.mock.calls.map(call => call[0])).toEqual([
                "insert character",
                "changed character",
                "select character"
            ]);
            expect(performance.getEntriesByType("measure")).toEqual([]);
        });
    });

    describe("transaction()", () => {
        // A bare database without the migrations, since the tests only need one table of their own.
        let bare: Database;
        const count = (): number => bare.sqlite.execute("SELECT count(*) AS n FROM t", []).rows[0]!.n as number;

        beforeEach(() => {
            bare = createDatabase(openSqlite(":memory:"));
            bare.sqlite.exec("CREATE TABLE t (id INTEGER PRIMARY KEY)");
        });

        it("commits when commit() is called", () => {
            {
                using tx = bare.transaction();
                bare.sqlite.exec("INSERT INTO t (id) VALUES (1)");
                tx.commit();
            }
            expect(count()).toBe(1);
            expect(bare.sqlite.isTransaction()).toBe(false);
        });

        it("rolls back when commit() is not called", () => {
            {
                // The binding is only there to be disposed at the end of the block.
                // oxlint-disable-next-line no-unused-vars
                using _tx = bare.transaction();
                bare.sqlite.exec("INSERT INTO t (id) VALUES (1)");
            }
            expect(count()).toBe(0);
            expect(bare.sqlite.isTransaction()).toBe(false);
        });

        it("rolls back when the block throws", () => {
            expect(() => {
                // oxlint-disable-next-line no-unused-vars
                using _tx = bare.transaction();
                bare.sqlite.exec("INSERT INTO t (id) VALUES (1)");
                throw new Error("boom");
            }).toThrow("boom");
            expect(count()).toBe(0);
            expect(bare.sqlite.isTransaction()).toBe(false);
        });

        it("nested scope uses a savepoint: inner rollback keeps outer work", () => {
            {
                using outer = bare.transaction();
                bare.sqlite.exec("INSERT INTO t (id) VALUES (1)");
                {
                    // oxlint-disable-next-line no-unused-vars
                    using _inner = bare.transaction();
                    bare.sqlite.exec("INSERT INTO t (id) VALUES (2)");
                    // no commit → inner rolls back to its savepoint
                }
                outer.commit();
            }
            expect(count()).toBe(1);
            expect(bare.sqlite.isTransaction()).toBe(false);
        });

        it("nested scope commits release into the outer transaction", () => {
            {
                using outer = bare.transaction();
                {
                    using inner = bare.transaction();
                    bare.sqlite.exec("INSERT INTO t (id) VALUES (1)");
                    inner.commit();
                }
                outer.commit();
            }
            expect(count()).toBe(1);
        });
    });
});
