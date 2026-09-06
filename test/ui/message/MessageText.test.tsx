// @vitest-environment jsdom
import {describe, expect, it} from "vitest";

import {MessageText} from "../../../src/ui/message/MessageText.tsx";
import {render} from "../../support/utils.tsx";

describe("MessageText", () => {
    it("marks speech, actions and emphasis, leaving narration plain", () => {
        const view = render(<MessageText text={'He nods. *She sits.* "Well, I *did* say so."'} testId="text" />);

        const spans = [...view.getByTestId("text").querySelectorAll("[data-span]")].map(span => [
            span.getAttribute("data-span"),
            span.textContent
        ]);
        // The asterisks are markup and go; the quotes are part of the speech and stay.
        expect(spans).toEqual([
            ["action", "She sits."],
            ["dialog", '"Well, I '],
            ["emphasis", "did"],
            ["dialog", ' say so."']
        ]);
        expect(view.getByTestId("text").textContent).toBe('He nods. She sits. "Well, I did say so."');
    });

    it("keeps line breaks", () => {
        const view = render(<MessageText text={"One.\n\nTwo."} testId="text" />);

        expect(view.getByTestId("text").textContent).toBe("One.\n\nTwo.");
        expect(getComputedStyle(view.getByTestId("text")).whiteSpace).toBe("pre-wrap");
    });
});
