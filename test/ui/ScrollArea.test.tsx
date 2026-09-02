import {describe, expect, it} from "vitest";

import {ScrollArea} from "../../src/ui/ScrollArea";
import {render} from "../utils";

const rows = (count: number) =>
    Array.from({length: count}, (_, i) => (
        <div key={i} style={{height: 24, flexShrink: 0}}>
            <text>{`row ${i}`}</text>
        </div>
    ));

/** A 200px tall box for the area to fill. */
const box = (children: React.ReactNode) => (
    <div style={{display: "flex", flexDirection: "column", width: 300, height: 200}}>{children}</div>
);

describe("ScrollArea", () => {
    it("shows the thumb and bottom fade only when the content overflows", async () => {
        const overflowing = await render(box(<ScrollArea testId="area">{rows(50)}</ScrollArea>));
        await overflowing.app.getByTestId("area-thumb").waitFor();
        expect(await overflowing.app.getByTestId("area-fade-bottom").count()).toBe(1);
        expect(await overflowing.app.getByTestId("area-fade-top").count()).toBe(0);
    });

    it("shows nothing when the content fits", async () => {
        const fitting = await render(box(<ScrollArea testId="area">{rows(2)}</ScrollArea>));
        await fitting.app.getByTestId("area").waitFor();
        expect(await fitting.app.getByTestId("area-thumb").count()).toBe(0);
        expect(await fitting.app.getByTestId("area-fade-bottom").count()).toBe(0);
    });

    it("shows the top fade after scrolling down", async () => {
        const {app} = await render(box(<ScrollArea testId="area">{rows(50)}</ScrollArea>));
        await app.getByTestId("area-thumb").waitFor();

        // A negative delta scrolls down, like a trackpad swipe.
        await app.getByTestId("area").wheel(0, -200);

        await app.getByTestId("area-fade-top").waitFor();
        expect(await app.getByTestId("area-fade-top").count()).toBe(1);
    });
});
