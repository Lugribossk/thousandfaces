import type {CompiledQuery} from "kysely";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {Database} from "../../src/db/Database.ts";
import {measureQuery, measureTableChange} from "../../src/db/queryProfile.ts";
import {createTestDatabase} from "../support/utils.tsx";

describe("measureQuery", () => {
    let db: Database;

    beforeEach(async () => {
        db = await createTestDatabase();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        performance.clearMeasures();
    });

    const detailOf = (compiled: CompiledQuery, rows: unknown[], numAffectedRows: bigint) => {
        const measure = vi.spyOn(performance, "measure");
        measureQuery(compiled, 10, 25, {rows, numAffectedRows});
        const [name, options] = measure.mock.calls[0]!;
        return {name, devtools: (options as PerformanceMeasureOptions).detail.devtools};
    };

    it("puts a select on the database track with its row count", () => {
        const compiled = db.query.selectFrom("character").where("name", "=", "Perseus").selectAll().compile();

        const {name, devtools} = detailOf(compiled, [{}, {}], 0n);

        expect(name).toBe("select character");
        expect(devtools.track).toBe("Database");
        expect(devtools.dataType).toBe("track-entry");
        expect(devtools.properties).toEqual([
            ["SQL", compiled.sql],
            ["Rows", "2"]
        ]);
    });

    it("puts a write on the same track with the affected count", () => {
        const compiled = db.query.updateTable("character").set({name: "Theseus"}).compile();

        const {name, devtools} = detailOf(compiled, [], 3n);

        expect(name).toBe("update character");
        expect(devtools.properties).toEqual([
            ["SQL", compiled.sql],
            ["Rows affected", "3"]
        ]);
    });

    it("never leaves the parameters, which are user data, in the entry", () => {
        const compiled = db.query.selectFrom("character").where("name", "=", "Perseus").selectAll().compile();

        const {devtools} = detailOf(compiled, [], 0n);

        expect(JSON.stringify(devtools)).not.toContain("Perseus");
    });

    it("names the changed tables so the queries after it can be traced back to the write", () => {
        const measure = vi.spyOn(performance, "measure");

        measureTableChange(["conversation", "message"], 10, 25);

        const [name, options] = measure.mock.calls[0]!;
        expect(name).toBe("changed conversation, message");
        expect((options as PerformanceMeasureOptions).detail.devtools.track).toBe("Database");
    });
});
