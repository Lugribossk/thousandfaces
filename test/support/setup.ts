import {cleanup, configure} from "@testing-library/react";
import {afterEach} from "vitest";

// Testing Library only unmounts between tests on its own when afterEach is a global, which vitest does not make it.
afterEach(cleanup);

// Renders under StrictMode like the app does, so its double renders and effect reruns are exercised by the tests too.
configure({reactStrictMode: true});
