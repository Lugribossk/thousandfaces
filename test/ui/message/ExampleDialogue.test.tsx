// @vitest-environment jsdom
import {describe, expect, it} from "vitest";

import {ExampleDialogue} from "../../../src/ui/message/ExampleDialogue.tsx";
import {render} from "../../support/utils.tsx";

describe("ExampleDialogue", () => {
    it("splits speaker labels from their lines and skips a leading separator", () => {
        const view = render(
            <ExampleDialogue text={'<START>\nUser: Who are you?\nPerseus: "A man who has looked at death."'} />
        );

        expect(view.getByText("User")).toBeDefined();
        expect(view.getByText("Perseus")).toBeDefined();
        expect(view.getByText("Who are you?")).toBeDefined();
        expect(view.getByText('"A man who has looked at death."')).toBeDefined();
        expect(view.queryByText("<START>")).toBeNull();
    });

    it("keeps lines without a speaker whole", () => {
        const view = render(<ExampleDialogue text={"The fire crackles.\nUser: Hello"} />);

        expect(view.getByText("The fire crackles.")).toBeDefined();
        expect(view.getByText("User")).toBeDefined();
    });
});
