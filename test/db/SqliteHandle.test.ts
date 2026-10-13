import fs from "node:fs";
import path from "node:path";

import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {openSqlite, type SqliteHandle} from "../../src/db/SqliteHandle.ts";

describe("openSqlite", () => {
    let dir: string;
    let sqlite: SqliteHandle;
    const pragma = (name: string) => Object.values(sqlite.execute(`PRAGMA ${name}`, []).rows[0]!)[0];

    beforeEach(() => {
        fs.mkdirSync(path.resolve("target", "test"), {recursive: true});
        dir = fs.mkdtempSync(path.resolve("target", "test", "sqlite-handle-"));
        sqlite = openSqlite(path.join(dir, "db.sqlite"));
    });

    afterEach(() => {
        sqlite.close();
        fs.rmSync(dir, {recursive: true, force: true});
    });

    it("makes a new file with the settings the app relies on", () => {
        expect(pragma("journal_mode")).toBe("wal");
        expect(pragma("page_size")).toBe(8192);
        // 2 is incremental.
        expect(pragma("auto_vacuum")).toBe(2);
    });

    it("refuses to write other files, since the renderer can run any SQL", () => {
        const other = path.join(dir, "other.sqlite");

        expect(() => sqlite.exec(`ATTACH DATABASE '${other}' AS other`)).toThrow("not authorized");
        expect(() => sqlite.execute("VACUUM INTO ?", [other])).toThrow("authorization denied");
        expect(fs.existsSync(other)).toBe(false);
    });

    it("leaves only the database file once closed", () => {
        sqlite.exec("CREATE TABLE t (id INTEGER PRIMARY KEY)");
        sqlite.exec("INSERT INTO t (id) VALUES (1)");
        sqlite.close();

        expect(fs.readdirSync(dir)).toEqual(["db.sqlite"]);
        // Opened again for afterEach to close.
        sqlite = openSqlite(path.join(dir, "db.sqlite"));
    });
});
