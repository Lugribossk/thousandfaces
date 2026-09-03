import {describe, expect, it, vi} from "vitest";

import {Checkbox} from "../../src/ui/form/Checkbox.tsx";
import {render} from "../utils";

describe("Checkbox", () => {
    it("reports the toggled value when clicked", async () => {
        const onChange = vi.fn();
        const {app} = await render(<Checkbox value={false} onChange={onChange} label="Verbose" testId="verbose" />);

        await app.getByTestId("verbose").click();

        expect(onChange).toHaveBeenCalledWith(true);
    });

    it("toggles when the label is clicked", async () => {
        const onChange = vi.fn();
        const {app} = await render(<Checkbox value={true} onChange={onChange} label="Verbose" testId="verbose" />);

        await app.getByText("Verbose").click();

        expect(onChange).toHaveBeenCalledWith(false);
    });

    it("ignores clicks while disabled", async () => {
        const onChange = vi.fn();
        const {app} = await render(
            <Checkbox value={false} onChange={onChange} label="Verbose" disabled testId="verbose" />
        );

        await app.getByTestId("verbose").click();

        expect(onChange).not.toHaveBeenCalled();
    });
});
