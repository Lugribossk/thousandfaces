import {cleanup} from "@testing-library/react";
import {afterEach} from "vitest";

// Testing Library only unmounts between tests on its own when afterEach is a global, which vitest does not make it.
afterEach(cleanup);
