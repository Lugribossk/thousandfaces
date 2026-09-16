// @vitest-environment jsdom
import {Typography} from "@mui/material";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ErrorBoundary} from "../../src/ui/ErrorBoundary.tsx";
import {render} from "../support/utils.tsx";

const Throws = ({message}: {message: string}): never => {
    throw new Error(message);
};

describe("ErrorBoundary", () => {
    beforeEach(() => {
        // React reports caught errors to console.error, which is just noise here.
        vi.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("renders the children when nothing fails", () => {
        const view = render(
            <ErrorBoundary>
                <Typography>All good</Typography>
            </ErrorBoundary>
        );

        expect(view.getByText("All good")).toBeDefined();
    });

    it("shows the error message when a child throws", () => {
        const view = render(
            <ErrorBoundary>
                <Throws message="Kaboom" />
            </ErrorBoundary>
        );

        expect(view.getByText("Kaboom")).toBeDefined();
    });

    it("goes back to the start page and renders the children again", async () => {
        let fail = true;
        const Sometimes = () => (fail ? <Throws message="Kaboom" /> : <Typography>Recovered</Typography>);
        window.location.hash = "#/characters/gone";
        const view = render(
            <ErrorBoundary>
                <Sometimes />
            </ErrorBoundary>
        );

        fail = false;
        await view.user.click(view.getByTestId("error-boundary-leave"));

        expect(window.location.hash).toBe("#/");
        expect(view.getByText("Recovered")).toBeDefined();
    });
});
