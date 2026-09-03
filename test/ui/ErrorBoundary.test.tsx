import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ErrorBoundary} from "../../src/ui/ErrorBoundary";
import {Typography} from "../../src/ui/Typography";
import {render} from "../utils";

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

    it("renders the children when nothing fails", async () => {
        const {renderer} = await render(
            <ErrorBoundary>
                <Typography>All good</Typography>
            </ErrorBoundary>
        );

        expect(renderer.findByText("All good")).toBeDefined();
    });

    it("shows the error message when a child throws", async () => {
        const {renderer} = await render(
            <ErrorBoundary>
                <Throws message="Kaboom" />
            </ErrorBoundary>
        );

        expect(renderer.findByText("Kaboom")).toBeDefined();
    });
});
