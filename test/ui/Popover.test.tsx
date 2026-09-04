import {describe, expect, it} from "vitest";

import {Popover} from "../../src/ui/Popover";
import {Typography} from "../../src/ui/Typography";
import {IconButton} from "../../src/ui/button/IconButton.tsx";
import {InfoIcon} from "../../src/ui/icons/Icons";
import {render} from "../utils";

describe("Popover", () => {
    it("opens from its trigger and closes on a click outside", async () => {
        const {app, renderer} = await render(
            <div style={{display: "flex", flexDirection: "column", width: 400, height: 400}}>
                <Popover
                    trigger={
                        <IconButton testId="trigger">
                            <InfoIcon />
                        </IconButton>
                    }
                >
                    <Typography>Details</Typography>
                </Popover>
                <div testId="outside" style={{flexGrow: 1}} />
            </div>
        );

        expect(renderer.findByText("Details")).toBeUndefined();

        await app.getByTestId("trigger").click();
        await app.getByText("Details").waitFor();
        expect(renderer.findByText("Details")).toBeDefined();

        await app.getByTestId("outside").click();
        await expect.poll(() => renderer.findByText("Details")).toBeUndefined();
    });
});
