import {type App, connectTest} from "@gpuix/react/automation";
import {createTestRoot, type TestRenderer, type TestRoot} from "@gpuix/react/testing";
import type {ReactNode} from "react";
import {afterEach} from "vitest";

let testRoot: TestRoot | undefined;

/**
 * Renders the given UI headlessly and returns an automation App for driving it, plus the renderer for inspecting the rendered content.
 */
export const render = async (node: ReactNode): Promise<{app: App; renderer: TestRenderer}> => {
    testRoot = createTestRoot();
    testRoot.render(node);
    return {app: await connectTest(testRoot.renderer), renderer: testRoot.renderer};
};

afterEach(() => {
    testRoot?.unmount();
    testRoot = undefined;
});
