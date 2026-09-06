// @vitest-environment jsdom
import {MenuItem} from "@mui/material";
import {describe, expect, it, vi} from "vitest";

import {Select} from "../../../src/ui/form/Select.tsx";
import {render} from "../../support/utils.tsx";

describe("Select", () => {
    it("picks a MenuItem and reports its value", async () => {
        const onChange = vi.fn();
        const view = render(
            <Select value="" onChange={onChange} placeholder="Pick a model" testId="model">
                <MenuItem value="claude-sonnet-5">Sonnet</MenuItem>
                <MenuItem value="claude-opus-5">Opus</MenuItem>
            </Select>
        );

        expect(view.getByText("Pick a model")).toBeDefined();

        await view.user.click(view.getByTestId("model"));
        await view.user.click(view.getByText("Opus"));

        expect(onChange).toHaveBeenCalledWith("claude-opus-5");
    });

    it("shows an empty-valued item's content when there is no placeholder", () => {
        const view = render(
            <Select value="" onChange={() => {}} testId="model">
                <MenuItem value="">The default</MenuItem>
                <MenuItem value="claude-opus-5">Opus</MenuItem>
            </Select>
        );

        expect(view.getByTestId("model").textContent).toBe("The default");
    });

    it("shows the picked item's content", () => {
        const view = render(
            <Select value="claude-opus-5" onChange={() => {}} testId="model">
                <MenuItem value="claude-opus-5">Opus</MenuItem>
            </Select>
        );

        expect(view.getByTestId("model").textContent).toBe("Opus");
    });
});
