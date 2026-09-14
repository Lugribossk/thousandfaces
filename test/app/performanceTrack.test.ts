import {afterEach, describe, expect, it, vi} from "vitest";

import {trackEntry} from "../../src/app/performanceTrack.ts";

describe("trackEntry", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        performance.clearMeasures();
    });

    it("measures the span with the devtools track detail", () => {
        const measure = vi.spyOn(performance, "measure");

        trackEntry("Database", "select character", 10, 25, {color: "primary", properties: [["Rows", "2"]]});

        const [name, options] = measure.mock.calls[0]!;
        expect(name).toBe("select character");
        expect(options).toEqual({
            start: 10,
            end: 25,
            detail: {
                devtools: {
                    dataType: "track-entry",
                    track: "Database",
                    color: "primary",
                    properties: [["Rows", "2"]]
                }
            }
        });
    });

    it("records a real measure spanning the entry and then drops it from the timeline again", async () => {
        const observed = await new Promise<PerformanceEntry[]>(resolve => {
            const observer = new PerformanceObserver(list => {
                observer.disconnect();
                resolve(list.getEntries());
            });
            observer.observe({entryTypes: ["measure"]});
            trackEntry("LLM", "wait for first token", 10, 25);
        });

        expect(observed.map(entry => [entry.name, entry.startTime, entry.duration])).toEqual([
            ["wait for first token", 10, 15]
        ]);
        expect(performance.getEntriesByType("measure")).toEqual([]);
    });
});
