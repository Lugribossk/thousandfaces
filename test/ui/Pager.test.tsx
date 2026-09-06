// @vitest-environment jsdom
import {describe, expect, it, vi} from "vitest";

import {Pager} from "../../src/ui/Pager.tsx";
import {render} from "../support/utils.tsx";

describe("Pager", () => {
    it("shows the position and steps either way", async () => {
        const onChange = vi.fn();
        const view = render(<Pager index={1} count={3} onChange={onChange} testId="page" />);

        expect(view.getByTestId("page-position").textContent).toBe("2 / 3");

        await view.user.click(view.getByTestId("page-next"));
        await view.user.click(view.getByTestId("page-previous"));

        expect(onChange.mock.calls).toEqual([[2], [0]]);
    });

    const disabled = (view: ReturnType<typeof render>, testId: string) =>
        (view.getByTestId(testId) as HTMLButtonElement).disabled;

    it("stops at the ends", () => {
        const first = render(<Pager index={0} count={3} onChange={() => {}} testId="page" />);
        expect(disabled(first, "page-previous")).toBe(true);
        expect(disabled(first, "page-next")).toBe(false);
        first.unmount();

        const last = render(<Pager index={2} count={3} onChange={() => {}} testId="page" />);
        expect(disabled(last, "page-previous")).toBe(false);
        expect(disabled(last, "page-next")).toBe(true);
    });

    it("disables both buttons when disabled", () => {
        const view = render(<Pager index={1} count={3} onChange={() => {}} disabled testId="page" />);

        expect(disabled(view, "page-previous")).toBe(true);
        expect(disabled(view, "page-next")).toBe(true);
    });
});
