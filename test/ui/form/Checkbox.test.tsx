// @vitest-environment jsdom
import {describe, expect, it, vi} from "vitest";

import {Checkbox} from "../../../src/ui/form/Checkbox.tsx";
import {render} from "../../support/utils.tsx";

describe("Checkbox", () => {
    it("reports the toggled value when clicked", async () => {
        const onChange = vi.fn();
        const view = render(<Checkbox value={false} onChange={onChange} label="Verbose" testId="verbose" />);

        await view.user.click(view.getByTestId("verbose"));

        expect(onChange).toHaveBeenCalledWith(true);
    });

    it("toggles when the label is clicked", async () => {
        const onChange = vi.fn();
        const view = render(<Checkbox value={true} onChange={onChange} label="Verbose" testId="verbose" />);

        await view.user.click(view.getByText("Verbose"));

        expect(onChange).toHaveBeenCalledWith(false);
    });

    it("disables the input while disabled", () => {
        const view = render(<Checkbox value={false} onChange={() => {}} label="Verbose" disabled testId="verbose" />);

        // The browser does not deliver clicks to a disabled input, which jsdom does not model, so this is the check.
        expect((view.getByTestId("verbose") as HTMLInputElement).disabled).toBe(true);
    });
});
