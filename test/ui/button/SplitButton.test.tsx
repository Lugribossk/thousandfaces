// @vitest-environment jsdom
import {MenuItem} from "@mui/material";
import {describe, expect, it, vi} from "vitest";

import {SplitButton} from "../../../src/ui/button/SplitButton.tsx";
import {render} from "../../support/utils.tsx";

const renderButton = (onClick: () => void, onOther: () => void, disabled = false) =>
    render(
        <SplitButton label="Save" onClick={onClick} disabled={disabled} testId="save">
            <MenuItem onClick={onOther}>Save a copy</MenuItem>
        </SplitButton>
    );

describe("SplitButton", () => {
    it("runs the usual action without opening the menu", async () => {
        const onClick = vi.fn();
        const onOther = vi.fn();
        const view = renderButton(onClick, onOther);

        await view.user.click(view.getByText("Save"));

        expect(onClick).toHaveBeenCalledTimes(1);
        expect(view.queryByText("Save a copy")).toBeNull();
        expect(onOther).not.toHaveBeenCalled();
    });

    it("picks an item from the menu and closes it", async () => {
        const onClick = vi.fn();
        const onOther = vi.fn();
        const view = renderButton(onClick, onOther);

        await view.user.click(view.getByTestId("save-menu"));
        await view.user.click(view.getByText("Save a copy"));

        expect(onOther).toHaveBeenCalledTimes(1);
        expect(onClick).not.toHaveBeenCalled();
        expect(view.queryByText("Save a copy")).toBeNull();
    });

    it("disables both buttons", () => {
        const view = renderButton(
            () => {},
            () => {},
            true
        );

        expect((view.getByTestId("save") as HTMLButtonElement).disabled).toBe(true);
        expect((view.getByTestId("save-menu") as HTMLButtonElement).disabled).toBe(true);
    });
});
