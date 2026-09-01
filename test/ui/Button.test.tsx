import {describe, expect, it, vi} from "vitest";

import {Button} from "../../src/ui/Button";

import {render} from "./utils";

describe("Button", () => {
    it("fires onClick when clicked", async () => {
        const onClick = vi.fn();
        const {app} = await render(
            <Button onClick={onClick} testId="save">
                Save
            </Button>
        );

        await app.getByTestId("save").click();

        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("ignores clicks while disabled", async () => {
        const onClick = vi.fn();
        const {app} = await render(
            <Button onClick={onClick} disabled testId="save">
                Save
            </Button>
        );

        await app.getByTestId("save").click();

        expect(onClick).not.toHaveBeenCalled();
    });

    it("hides the label and ignores clicks while loading", async () => {
        const onClick = vi.fn();
        const {app, renderer} = await render(
            <Button onClick={onClick} loading testId="save">
                Save
            </Button>
        );

        await app.getByTestId("save").click();

        expect(onClick).not.toHaveBeenCalled();
        expect(renderer.findByText("Save")).toBeUndefined();
    });
});
