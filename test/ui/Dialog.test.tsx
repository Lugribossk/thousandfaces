import {describe, expect, it, vi} from "vitest";

import {Dialog, DialogContent} from "../../src/ui/Dialog";

import {render} from "./utils";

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
});
