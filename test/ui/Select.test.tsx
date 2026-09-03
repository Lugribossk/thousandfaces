import {describe, expect, it, vi} from "vitest";

import {MenuItem} from "../../src/ui/Menu";
import {Select} from "../../src/ui/form/Select.tsx";
import {render} from "../utils";

describe("Select", () => {
    it("picks a MenuItem and reports its value", async () => {
        const onChange = vi.fn();
        const {app} = await render(
            <Select value="" onChange={onChange} placeholder="Pick a model" testId="model">
                <MenuItem value="claude-sonnet-5">Sonnet</MenuItem>
                <MenuItem value="claude-opus-5">Opus</MenuItem>
            </Select>
        );

        await app.getByTestId("model").click();
        await app.getByText("Opus").click();

        expect(onChange).toHaveBeenCalledWith("claude-opus-5");
    });
});
