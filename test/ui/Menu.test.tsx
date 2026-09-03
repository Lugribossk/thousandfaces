import {describe, expect, it, vi} from "vitest";

import {Menu, MenuItem} from "../../src/ui/Menu";
import {IconButton} from "../../src/ui/button/IconButton.tsx";
import {MoreVerticalIcon} from "../../src/ui/icons/Icons";
import {render} from "../utils";

describe("Menu", () => {
    it("opens from its trigger and fires the picked item's onClick", async () => {
        const onRename = vi.fn();
        const onDelete = vi.fn();
        const {app, renderer} = await render(
            <Menu
                trigger={
                    <IconButton>
                        <MoreVerticalIcon />
                    </IconButton>
                }
                testId="actions"
            >
                <MenuItem onClick={onRename}>Rename</MenuItem>
                <MenuItem onClick={onDelete}>Delete</MenuItem>
            </Menu>
        );

        expect(renderer.findByText("Delete")).toBeUndefined();

        await app.getByTestId("actions").click();
        await app.getByText("Delete").click();

        expect(onDelete).toHaveBeenCalledTimes(1);
        expect(onRename).not.toHaveBeenCalled();
    });
});
