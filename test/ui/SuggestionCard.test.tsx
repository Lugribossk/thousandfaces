// @vitest-environment jsdom
import {describe, expect, it, vi} from "vitest";

import {SuggestionCard} from "../../src/ui/SuggestionCard.tsx";
import {render} from "../support/utils.tsx";

const renderCard = (onRevise: (instruction: string) => Promise<void>, onUse = () => {}) =>
    render(
        <SuggestionCard
            title="A scene"
            changePlaceholder="Describe a change"
            onRevise={onRevise}
            onUse={onUse}
            testId="suggestion"
        >
            <p>The content</p>
        </SuggestionCard>
    );

describe("SuggestionCard", () => {
    it("shows the title and content and takes the suggestion", async () => {
        const onUse = vi.fn();
        const view = renderCard(async () => {}, onUse);

        expect(view.getByText("A scene")).toBeDefined();
        expect(view.getByText("The content")).toBeDefined();

        await view.user.click(view.getByTestId("use-suggestion"));

        expect(onUse).toHaveBeenCalledTimes(1);
    });

    it("sends the instruction to revise and clears it afterwards", async () => {
        const onRevise = vi.fn(async () => {});
        const view = renderCard(onRevise);

        expect((view.getByTestId("change-suggestion") as HTMLButtonElement).disabled).toBe(true);

        await view.user.type(view.getByTestId("change-instruction"), "Make it rain");
        await view.user.click(view.getByTestId("change-suggestion"));

        expect(onRevise).toHaveBeenCalledWith("Make it rain", expect.any(AbortSignal));
        expect((view.getByTestId("change-instruction") as HTMLInputElement).value).toBe("");
    });

    it("shows why a change failed and keeps the instruction", async () => {
        const view = renderCard(async () => {
            throw new Error("The model is away.");
        });

        await view.user.type(view.getByTestId("change-instruction"), "Make it rain{Enter}");

        expect(await view.findByText("The model is away.")).toBeDefined();
        expect((view.getByTestId("change-instruction") as HTMLInputElement).value).toBe("Make it rain");
    });
});
