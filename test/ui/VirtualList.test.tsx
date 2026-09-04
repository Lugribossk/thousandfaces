import {describe, expect, it} from "vitest";

import {VirtualList} from "../../src/ui/VirtualList";
import {createTestDatabase, render, TestProviders} from "../utils";

const rows = (count: number) =>
    Array.from({length: count}, (_, i) => (
        <div key={i} testId={`row-${i}`} style={{height: 24, flexShrink: 0}}>
            <text>{`row ${i}`}</text>
        </div>
    ));

const renderList = async (count: number) => {
    const db = await createTestDatabase();
    return render(
        <TestProviders db={db}>
            <div style={{display: "flex", flexDirection: "column", width: 300, height: 200}}>
                <VirtualList testId="list">{rows(count)}</VirtualList>
            </div>
        </TestProviders>
    );
};

describe("VirtualList", () => {
    // Locators see every retained React row whether or not it is built, so culling itself cannot be asserted here.
    it("lays the rows out in order and scrolls to the end", async () => {
        const {app} = await renderList(200);
        await app.getByTestId("row-0").waitFor();
        const first = await app.getByTestId("row-0").bounds();
        const second = await app.getByTestId("row-1").bounds();
        expect(second.y - first.y).toBe(24);

        // A negative delta scrolls down, like a trackpad swipe.
        await app.getByTestId("list").wheel(0, -100_000);

        const last = await app.getByTestId("row-199").bounds();
        expect(last.y).toBeGreaterThanOrEqual(0);
        expect(last.y).toBeLessThan(200);
    });

    it("fades the edges that have more rows behind them", async () => {
        const {app} = await renderList(200);
        await app.getByTestId("list-fade-bottom").waitFor();
        expect(await app.getByTestId("list-fade-top").count()).toBe(0);

        await app.getByTestId("list").wheel(0, -200);
        await app.getByTestId("list-fade-top").waitFor();
        expect(await app.getByTestId("list-fade-bottom").count()).toBe(1);

        await app.getByTestId("list").wheel(0, -100_000);
        await app.getByTestId("row-199").waitFor();
        expect(await app.getByTestId("list-fade-bottom").count()).toBe(0);
        expect(await app.getByTestId("list-fade-top").count()).toBe(1);
    });

    it("shows no fades when the rows fit", async () => {
        const {app} = await renderList(3);
        await app.getByTestId("row-0").waitFor();

        await app.getByTestId("list").wheel(0, -200);

        expect(await app.getByTestId("list-fade-top").count()).toBe(0);
        expect(await app.getByTestId("list-fade-bottom").count()).toBe(0);
    });
});
