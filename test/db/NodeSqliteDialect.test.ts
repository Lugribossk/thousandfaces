import {beforeEach, describe, expect, it, vi} from "vitest";

import {TableChangeEmitter} from "../../src/db/NodeSqliteDialect.ts";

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
