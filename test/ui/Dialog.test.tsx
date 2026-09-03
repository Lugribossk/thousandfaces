import {useState} from "react";
import {describe, expect, it, vi} from "vitest";

import {Dialog, DialogActions, DialogContent, DialogProvider} from "../../src/ui/Dialog";
import {Button} from "../../src/ui/button/Button.tsx";
import {render} from "../utils";

/** Lets the effect that hands a Dialog to its DialogProvider commit. */
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe("Dialog", () => {
    it("shows the title and closes from the close button", async () => {
        const onClose = vi.fn();
        const {app, renderer} = await render(
            <Dialog title="Create character" onClose={onClose}>
                <DialogContent>content here</DialogContent>
            </Dialog>
        );

        expect(renderer.findByText("Create character")).toBeDefined();

        await app.getByTestId("dialog-close").click();

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("covers the whole window when nested under a DialogProvider", async () => {
        const onClose = vi.fn();
        const {app, renderer} = await render(
            <DialogProvider>
                <div style={{display: "flex", flexDirection: "column", width: "100%", height: "100%"}}>
                    <div style={{height: 150}} />
                    <div style={{display: "flex", marginLeft: 100}}>
                        <Dialog testId="dialog" title="Nested" onClose={onClose}>
                            <DialogContent>content here</DialogContent>
                        </Dialog>
                    </div>
                </div>
            </DialogProvider>
        );
        await tick();
        renderer.flush();

        const panel = renderer.findByTestId("dialog");
        const windowSize = renderer.getWindowSize();
        // The backdrop is the panel's parent and should cover the window, not the offset parent.
        expect(renderer.getElementBounds(panel!.parentId!)).toEqual([0, 0, windowSize.width, windowSize.height]);

        await app.getByTestId("dialog-close").click();

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("keeps the page visible while open and after closing", async () => {
        const Page = () => {
            const [open, setOpen] = useState(false);

            return (
                <div style={{display: "flex", flexDirection: "column", width: "100%", height: "100%"}}>
                    <Button testId="open" onClick={() => setOpen(true)}>
                        Open
                    </Button>
                    {open && (
                        <Dialog testId="dialog" title="Hello" onClose={() => setOpen(false)}>
                            <DialogContent>content here</DialogContent>
                        </Dialog>
                    )}
                </div>
            );
        };
        const {app, renderer} = await render(
            <DialogProvider>
                <Page />
            </DialogProvider>
        );

        await app.getByTestId("open").click();
        await tick();
        renderer.flush();

        expect(renderer.findByTestId("dialog")).toBeDefined();
        expect(renderer.findByText("Open")).toBeDefined();

        await app.getByTestId("dialog-close").click();
        await tick();
        renderer.flush();

        expect(renderer.findByTestId("dialog")).toBeUndefined();
        expect(renderer.findByText("Open")).toBeDefined();
    });

    it("keeps the actions inside the window when the content is too tall", async () => {
        const {renderer} = await render(
            <Dialog testId="dialog" title="Tall" onClose={() => {}}>
                <DialogContent>
                    <div style={{height: 3000}} />
                </DialogContent>
                <DialogActions testId="actions">
                    <Button onClick={() => {}}>Save</Button>
                </DialogActions>
            </Dialog>
        );
        renderer.flush();

        const windowSize = renderer.getWindowSize();
        const [, top, , height] = renderer.getElementBounds(renderer.findByTestId("actions")!.id)!;
        expect(top! + height!).toBeLessThanOrEqual(windowSize.height);
        expect(renderer.findByText("Save")).toBeDefined();
    });

    it("closes when clicking outside the panel", async () => {
        const onClose = vi.fn();
        const {app} = await render(
            <Dialog title="Create character" onClose={onClose}>
                <DialogContent>content here</DialogContent>
            </Dialog>
        );

        // The panel is centered in the offscreen window, so a corner click lands on the backdrop.
        await app.mouse.click({x: 5, y: 5});

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("stays open on backdrop clicks with disableBackdropClose", async () => {
        const onClose = vi.fn();
        const {app} = await render(
            <Dialog title="Edit character" onClose={onClose} disableBackdropClose>
                <DialogContent>content here</DialogContent>
            </Dialog>
        );

        await app.mouse.click({x: 5, y: 5});

        expect(onClose).not.toHaveBeenCalled();
    });
});
