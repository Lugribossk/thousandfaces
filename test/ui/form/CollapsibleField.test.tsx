// @vitest-environment jsdom
import {useState} from "react";
import {describe, expect, it, vi} from "vitest";

import {CollapsibleField} from "../../../src/ui/form/CollapsibleField.tsx";
import {render} from "../../support/utils.tsx";

const Editable = ({initial, onToggle}: {initial: string; onToggle?: (enabled: boolean) => void}) => {
    const [value, setValue] = useState(initial);
    const [enabled, setEnabled] = useState(true);
    return (
        <CollapsibleField
            label="Scenario"
            value={value}
            onChange={setValue}
            enabled={onToggle ? enabled : undefined}
            onToggle={next => {
                setEnabled(next);
                onToggle?.(next);
            }}
            testId="scenario"
        />
    );
};

describe("CollapsibleField", () => {
    it("shows the first line collapsed and the field once expanded", async () => {
        const view = render(<Editable initial={"A beach at dusk.\nWaves." + "x".repeat(100)} />);
        const collapse = () => view.getByTestId("scenario").closest(".MuiCollapse-root")!;

        expect(view.getByTestId("scenario-preview").textContent).toBe("A beach at dusk.");
        expect(view.getByTestId("scenario-toggle").textContent).toContain("~31");
        expect(collapse().className).toContain("MuiCollapse-hidden");

        await view.user.click(view.getByTestId("scenario-toggle"));

        expect(collapse().className).not.toContain("MuiCollapse-hidden");
        expect(view.queryByTestId("scenario-preview")).toBeNull();
        await view.user.type(view.getByTestId("scenario"), " Gulls.");
        expect((view.getByTestId("scenario") as HTMLTextAreaElement).value).toContain("Gulls.");
    });

    it("says when the text is empty", () => {
        const view = render(<Editable initial="" />);
        expect(view.getByTestId("scenario-preview").textContent).toBe("Empty");
    });

    it("has no switch without an enabled state", () => {
        expect(render(<Editable initial="a" />).queryByTestId("scenario-switch")).toBeNull();
    });

    it("toggles with the switch without expanding the field", async () => {
        const onToggle = vi.fn();
        const view = render(<Editable initial="a" onToggle={onToggle} />);
        await view.user.click(view.getByTestId("scenario-switch"));

        expect(onToggle).toHaveBeenCalledWith(false);
        expect(view.getByTestId("scenario").closest(".MuiCollapse-root")!.className).toContain("MuiCollapse-hidden");
    });
});
