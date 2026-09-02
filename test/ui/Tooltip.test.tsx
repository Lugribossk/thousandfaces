import {describe, expect, it} from "vitest";

import {Tooltip, TooltipProvider} from "../../src/ui/Tooltip";
import {render} from "../utils";

describe("Tooltip", () => {
    it("shows the title while hovering the child", async () => {
        const {app, renderer} = await render(
            <TooltipProvider>
                <Tooltip title="Search everything">
                    <div testId="target" style={{width: 40, height: 40}} />
                </Tooltip>
            </TooltipProvider>
        );

        expect(renderer.findByText("Search everything")).toBeUndefined();

        await app.getByTestId("target").hover();
        await app.getByText("Search everything").waitFor();

        expect(renderer.findByText("Search everything")).toBeDefined();
    });
});
