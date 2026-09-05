import {defineConfig} from "vitest/config";

// The end-to-end tests, which start the app in Electron and so run one at a time and take a while each.
export default defineConfig({
    test: {
        include: ["test/app/**/*.test.ts"],
        fileParallelism: false,
        testTimeout: 30000
    }
});
