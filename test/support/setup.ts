import {cleanup, configure} from "@testing-library/react";
import {afterEach} from "vitest";

import {configureI18n} from "../../src/app/i18n.ts";

// Components render translated text, so the locales are loaded like the renderer does.
configureI18n("en");

// Testing Library only unmounts between tests on its own when afterEach is a global, which vitest does not make it.
afterEach(cleanup);

// Renders under StrictMode like the app does, so its double renders and effect reruns are exercised by the tests too.
configure({reactStrictMode: true});
