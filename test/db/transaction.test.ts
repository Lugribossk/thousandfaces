import {beforeEach, describe, expect, test} from "vitest";

import {createDb, type DatabaseWrapper} from "../../src/db/db.ts";

let db: DatabaseWrapper;

const count = (): number => (db.sqlite.prepare("SELECT count(*) AS n FROM t").get() as {n: number}).n;

beforeEach(() => {
    db = createDb(":memory:");
    db.sqlite.exec("CREATE TABLE t (id INTEGER PRIMARY KEY)");
});

describe("transaction()", () => {
    test("commits when commit() is called", () => {
        {
            using tx = db.transaction();
            db.sqlite.exec("INSERT INTO t (id) VALUES (1)");
            tx.commit();
        }
        expect(count()).toBe(1);
        expect(db.sqlite.isTransaction).toBe(false);
    });

    test("rolls back when commit() is not called", () => {
        {
            using _tx = db.transaction();
            db.sqlite.exec("INSERT INTO t (id) VALUES (1)");
        }
        expect(count()).toBe(0);
        expect(db.sqlite.isTransaction).toBe(false);
    });

    test("rolls back when the block throws", () => {
        expect(() => {
            using _tx = db.transaction();
            db.sqlite.exec("INSERT INTO t (id) VALUES (1)");
            throw new Error("boom");
        }).toThrow("boom");
        expect(count()).toBe(0);
        expect(db.sqlite.isTransaction).toBe(false);
    });

    test("nested scope uses a savepoint: inner rollback keeps outer work", () => {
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

    test("nested scope commits release into the outer transaction", () => {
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
