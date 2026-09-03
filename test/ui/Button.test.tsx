import type {ReactNode} from "react";
import {describe, expect, it, vi} from "vitest";
import {Router} from "wouter";
import {memoryLocation} from "wouter/memory-location";

import {Button} from "../../src/ui/button/Button.tsx";
import {render} from "../utils";

describe("Button", () => {
    it("fires onClick when clicked", async () => {
        const onClick = vi.fn();
        const {app} = await render(
            <Button onClick={onClick} testId="save">
                Save
            </Button>
        );

        await app.getByTestId("save").click();

        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("ignores clicks while disabled", async () => {
        const onClick = vi.fn();
        const {app} = await render(
            <Button onClick={onClick} disabled testId="save">
                Save
            </Button>
        );

        await app.getByTestId("save").click();

        expect(onClick).not.toHaveBeenCalled();
    });

    it("renders every variant at the same height", async () => {
        // A button's own bounds exclude its border, so measure a snug wrapper around each one.
        const wrap = (button: ReactNode, testId: string) => (
            <div testId={testId} style={{display: "flex", flexDirection: "column"}}>
                {button}
            </div>
        );
        const {app} = await render(
            <div style={{display: "flex", flexDirection: "row", alignItems: "flex-start"}}>
                {wrap(<Button onClick={() => {}}>Contained</Button>, "contained")}
                {wrap(
                    <Button variant="outlined" onClick={() => {}}>
                        Outlined
                    </Button>,
                    "outlined"
                )}
                {wrap(
                    <Button variant="text" onClick={() => {}}>
                        Text
                    </Button>,
                    "text"
                )}
            </div>
        );

        const contained = await app.getByTestId("contained").bounds();
        const outlined = await app.getByTestId("outlined").bounds();
        const text = await app.getByTestId("text").bounds();

        expect(outlined.height).toBe(contained.height);
        expect(text.height).toBe(contained.height);
    });

    it("navigates to its href when clicked", async () => {
        const location = memoryLocation({path: "/", record: true});
        const {app} = await render(
            <Router hook={location.hook}>
                <Button href="/settings" testId="settings">
                    Settings
                </Button>
            </Router>
        );

        await app.getByTestId("settings").click();

        expect(location.history.at(-1)).toBe("/settings");
    });

    it("hides the label and ignores clicks while loading", async () => {
        const onClick = vi.fn();
        const {app, renderer} = await render(
            <Button onClick={onClick} loading testId="save">
                Save
            </Button>
        );

        await app.getByTestId("save").click();

        expect(onClick).not.toHaveBeenCalled();
        expect(renderer.findByText("Save")).toBeUndefined();
    });
});
