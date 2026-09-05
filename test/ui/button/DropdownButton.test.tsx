// @vitest-environment jsdom
import {MenuItem} from "@mui/material";
import {describe, expect, it, vi} from "vitest";

import {DropdownButton} from "../../../src/ui/button/DropdownButton.tsx";
import {SettingsIcon} from "../../../src/ui/icons/Icons.tsx";
import {render} from "../../support/utils.tsx";

describe("DropdownButton", () => {
    it("shows its label and picks an item", async () => {
        const onPick = vi.fn();
        const view = render(
            <DropdownButton label="Model" data-testid="model">
                <MenuItem onClick={onPick}>Sonnet</MenuItem>
            </DropdownButton>
        );

        expect(view.getByText("Model")).toBeDefined();

        await view.user.click(view.getByTestId("model"));
        await view.user.click(view.getByText("Sonnet"));

        expect(onPick).toHaveBeenCalledTimes(1);
    });

    it("renders an icon button when given an icon", async () => {
        const view = render(
            <DropdownButton icon={<SettingsIcon />} data-testid="settings">
                <MenuItem>Preferences</MenuItem>
            </DropdownButton>
        );

        expect(view.getByTestId("SettingsIcon")).toBeDefined();

        await view.user.click(view.getByTestId("settings"));

        expect(view.getByText("Preferences")).toBeDefined();
    });
});
