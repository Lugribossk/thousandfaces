import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {SuspenseBoundary} from "../../src/ui/SuspenseBoundary";
import {Typography} from "../../src/ui/Typography";

import {render} from "./utils";

const Throws = ({message}: {message: string}): never => {
    throw new Error(message);
};

describe("SuspenseBoundary", () => {
    beforeEach(() => {
        // React reports caught errors to console.error, which is just noise here.
        vi.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("renders the children when nothing fails", async () => {
        const {renderer} = await render(
            <SuspenseBoundary>
                <Typography>All good</Typography>
            </SuspenseBoundary>
        );

        expect(renderer.findByText("All good")).toBeDefined();
    });

    it("shows the error message when a child throws", async () => {
        const {renderer} = await render(
            <SuspenseBoundary>
                <Throws message="Kaboom" />
            </SuspenseBoundary>
        );

        expect(renderer.findByText("Kaboom")).toBeDefined();
    });
});
