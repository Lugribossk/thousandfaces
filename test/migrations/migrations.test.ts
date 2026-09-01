import fs from "node:fs";
import path from "node:path";

import {describe, expect, it} from "vitest";

import {migrations} from "../../src/migrations/migrations.ts";

const migrationsDir = path.join(import.meta.dirname, "../../src/migrations");

describe("migrations", () => {
    it("lists every migration file in the folder under its file name", () => {
        const files = fs
            .readdirSync(migrationsDir)
            .filter(file => file.endsWith(".ts") && file !== "migrations.ts")
            .map(file => file.replace(/\.ts$/, ""))
            .sort();

        expect(Object.keys(migrations).sort()).toEqual(files);
    });

    it("has an up and down for each migration", () => {
        for (const migration of Object.values(migrations)) {
            expect(typeof migration.up).toBe("function");
            expect(typeof migration.down).toBe("function");
        }
    });
});
