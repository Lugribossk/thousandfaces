import {defineConfig} from "vitest/config";

export default defineConfig({
    test: {
        include: ["test/**/*.test.{ts,tsx}"],
        // The end-to-end tests start Electron, so they run separately with npm run test:e2e.
        exclude: ["test/app/**", "**/node_modules/**"],
        setupFiles: ["test/support/setup.ts"]
    }
});
