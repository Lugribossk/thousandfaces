import fs from "node:fs";
import path from "node:path";

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {openLogging} from "../../src/electron/mainLogging.ts";

describe("openLogging", () => {
    let file: string;
    const home = "C:\\Users\\Someone";
    const written = () => fs.readFileSync(file, "utf8");

    beforeEach(() => {
        // The lines also go to the terminal.
        vi.spyOn(console, "log").mockImplementation(() => undefined);
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        // Left in place, since the file stays open until the process ends.
        fs.mkdirSync(path.resolve("target", "test"), {recursive: true});
        file = path.join(fs.mkdtempSync(path.resolve("target", "test", "main-logging-")), "app.log");
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("holds the lines until it knows the level, then writes the ones the level allows", () => {
        const logging = openLogging(file, home);
        logging.log("info", "Starting");
        logging.writeLine("error", "renderer", "app.ui: Broken");
        expect(written()).toBe("");

        logging.setLevel("warning");
        logging.log("warning", "Careful");
        logging.log("debug", "Details");

        const lines = written().trim().split("\n");
        expect(lines).toHaveLength(2);
        expect(lines[0]).toMatch(/ERROR {3}\[renderer\] app\.ui: Broken$/);
        expect(lines[1]).toMatch(/WARNING \[main\] app\.main: Careful$/);
    });

    it("writes nothing when off, also errors that are not from logtape", () => {
        const logging = openLogging(file, home);
        logging.setLevel("off");
        logging.writeLine("error", "renderer", "Uncaught TypeError: x is undefined");
        logging.log("error", "Load failed");

        expect(written()).toBe("");
    });

    it("writes everything at trace, whose lines arrive as debug", () => {
        const logging = openLogging(file, home);
        logging.setLevel("trace");
        logging.writeLine("debug", "renderer", "app.sql: SELECT 1");

        expect(written()).toContain("app.sql: SELECT 1");
    });

    it("writes the waiting lines at the default level when the setting never arrives", () => {
        const logging = openLogging(file, home);
        logging.log("info", "Starting");
        logging.log("error", "Preload failed");

        logging.writePending();

        expect(written()).not.toContain("Starting");
        expect(written()).toContain("Preload failed");
    });

    it("writes the home folder as ~ however a path spells it, but leaves other folders alone", () => {
        const logging = openLogging(file, home);
        logging.setLevel("warning");
        logging.log("error", "spawn C:\\Users\\Someone\\scoop\\llama-server.exe ENOENT");
        logging.log("error", "file:///C:/Users/Someone/data/app.log");
        logging.log("error", "{path: 'C:\\\\Users\\\\Someone\\\\data'}");
        logging.log("error", "c:\\users\\someone\\data");
        logging.log("error", "C:\\Users\\Someone");
        logging.log("error", "C:\\Users\\SomeoneElse\\data");

        expect(written()).toContain("spawn ~\\scoop\\llama-server.exe ENOENT");
        expect(written()).toContain("file:///~/data/app.log");
        expect(written()).toContain("{path: '~\\\\data'}");
        expect(written()).toContain("app.main: ~\\data");
        expect(written()).toMatch(/app\.main: ~$/m);
        expect(written()).toContain("C:\\Users\\SomeoneElse\\data");
        expect(written()).not.toMatch(/Users\\+Someone(?!Else)/i);
    });
});
