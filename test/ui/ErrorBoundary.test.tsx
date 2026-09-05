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
});
