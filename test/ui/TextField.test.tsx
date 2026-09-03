import {describe, expect, it, vi} from "vitest";

import {TextField} from "../../src/ui/form/TextField.tsx";
import {render} from "../utils";

describe("TextField", () => {
    it("reports typed text through onChange", async () => {
        const onChange = vi.fn();
        const {app} = await render(<TextField value="" onChange={onChange} testId="name" />);

        await app.getByTestId("name").fill("Perseus");

        expect(onChange).toHaveBeenCalledWith("Perseus");
    });

    it("calls onSubmit on enter", async () => {
        const onSubmit = vi.fn();
        const {app} = await render(<TextField value="Perseus" onChange={() => {}} onSubmit={onSubmit} testId="name" />);

        await app.getByTestId("name").press("enter");

        expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it("shows label and helperText", async () => {
        const {renderer} = await render(
            <TextField value="" onChange={() => {}} label="Name" helperText="A name is required." testId="name" />
        );

        expect(renderer.findByText("Name")).toBeDefined();
        expect(renderer.findByText("A name is required.")).toBeDefined();
    });
});
