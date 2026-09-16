import {defineConfig} from "vitest/config";

// The end-to-end tests, which start the packaged app in Electron and so run one at a time and take a while each.
export default defineConfig({
    test: {
        include: ["test/e2e/**/*.test.ts"],
        fileParallelism: false,
        testTimeout: 30000
    }
});
