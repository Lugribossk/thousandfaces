// @vitest-environment jsdom
import {DialogContent} from "@mui/material";
import {describe, expect, it, vi} from "vitest";

import {DialogWithClose} from "../../src/ui/DialogWithClose.tsx";
import {render} from "../support/utils.tsx";

describe("DialogWithClose", () => {
    it("shows the title and closes from the close button", async () => {
        const onClose = vi.fn();
        const view = render(
            <DialogWithClose title="Create character" onClose={onClose}>
                <DialogContent>content here</DialogContent>
            </DialogWithClose>
        );

        expect(view.getByText("Create character")).toBeDefined();

        await view.user.click(view.getByTestId("dialog-close"));

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("closes on escape even with the backdrop close disabled", async () => {
        const onClose = vi.fn();
        const view = render(
            <DialogWithClose title="Edit" onClose={onClose} disableBackdropClose>
                <DialogContent>content here</DialogContent>
            </DialogWithClose>
        );

        await view.user.keyboard("{Escape}");

        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
