import {describe, expect, it, vi} from "vitest";

import {MenuItem} from "../../src/ui/Menu";
import {DropdownButton} from "../../src/ui/button/DropdownButton.tsx";
import {SettingsIcon} from "../../src/ui/icons/Icons";
import {render} from "../utils";

describe("DropdownButton", () => {
    it("shows its label and picks an item", async () => {
        const onPick = vi.fn();
        const {app, renderer} = await render(
            <DropdownButton label="Model" testId="model">
                <MenuItem onClick={onPick}>Sonnet</MenuItem>
            </DropdownButton>
        );

        expect(renderer.findByText("Model")).toBeDefined();

        await app.getByTestId("model").click();
        await app.getByText("Sonnet").click();

        expect(onPick).toHaveBeenCalledTimes(1);
    });

    it("renders an icon button when given an icon", async () => {
        const {app} = await render(
            <DropdownButton icon={<SettingsIcon />} testId="settings">
                <MenuItem onClick={() => {}}>Preferences</MenuItem>
            </DropdownButton>
        );

        await app.getByTestId("SettingsIcon").waitFor();
        await app.getByTestId("settings").click();
        await app.getByText("Preferences").waitFor();
    });
});
