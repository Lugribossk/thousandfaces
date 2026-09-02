import {describe, expect, it, vi} from "vitest";

import {Alert} from "../../src/ui/Alert";
import {render} from "../utils";

const longText =
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.";

describe("Alert", () => {
    it("shows the message and closes from the close button", async () => {
        const onClose = vi.fn();
        const {app, renderer} = await render(
            <Alert severity="error" onClose={onClose} testId="alert">
                Oh noes
            </Alert>
        );

        expect(renderer.findByText("Oh noes")).toBeDefined();

        await app.getByTestId("alert-close").click();

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("wraps long text inside its container instead of overflowing", async () => {
        const {app} = await render(
            <div style={{display: "flex", flexDirection: "column", width: 400}}>
                <Alert severity="info" testId="alert">
                    {longText}
                </Alert>
            </div>
        );

        const bounds = await app.getByTestId("alert").bounds();
        expect(bounds.width).toBeLessThanOrEqual(400);
        // Wrapped text is taller than a single line.
        expect(bounds.height).toBeGreaterThan(40);
    });
});
