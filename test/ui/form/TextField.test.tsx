// @vitest-environment jsdom
import {describe, expect, it, vi} from "vitest";

import {TextField} from "../../../src/ui/form/TextField.tsx";
import {render} from "../../support/utils.tsx";

describe("TextField", () => {
    it("reports typed text through onChange", async () => {
        const onChange = vi.fn();
        const view = render(<TextField value="" onChange={onChange} testId="name" />);

        await view.user.type(view.getByTestId("name"), "P");

        expect(onChange).toHaveBeenCalledWith("P");
    });

    it("calls onSubmit on enter but not on shift-enter", async () => {
        const onSubmit = vi.fn();
        const view = render(
            <TextField value="Perseus" onChange={() => {}} onSubmit={onSubmit} multiline testId="name" />
        );

        await view.user.type(view.getByTestId("name"), "{Shift>}{Enter}{/Shift}");
        expect(onSubmit).not.toHaveBeenCalled();

        await view.user.type(view.getByTestId("name"), "{Enter}");
        expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it("shows label and helperText", () => {
        const view = render(
            <TextField value="" onChange={() => {}} label="Name" helperText="A name is required." testId="name" />
        );

        expect(view.getByLabelText("Name")).toBeDefined();
        expect(view.getByText("A name is required.")).toBeDefined();
    });
});
