// @vitest-environment jsdom
import {describe, expect, it} from "vitest";

import {ThinkingBlock} from "../../../src/ui/message/ThinkingBlock.tsx";
import {render} from "../../support/utils.tsx";

describe("ThinkingBlock", () => {
    it("starts collapsed and expands on click", async () => {
        const view = render(<ThinkingBlock thinking="Let me think." streaming={false} />);
        const collapse = () => view.getByTestId("message-thinking").closest(".MuiCollapse-root")!;

        expect(view.getByTestId("thinking-toggle").textContent).toBe("Thought");
        expect(collapse().className).toContain("MuiCollapse-hidden");

        await view.user.click(view.getByTestId("thinking-toggle"));

        expect(collapse().className).not.toContain("MuiCollapse-hidden");
        expect(view.getByTestId("message-thinking").textContent).toBe("Let me think.");
    });

    it("says it is still thinking while streaming", () => {
        const view = render(<ThinkingBlock thinking="" streaming />);

        expect(view.getByTestId("thinking-toggle").textContent).toBe("Thinking");
        expect(view.getByRole("progressbar")).toBeDefined();
    });
});
