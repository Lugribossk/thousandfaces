import path from "node:path";

import react from "@vitejs/plugin-react";
import license from "rollup-plugin-license";
import {defineConfig} from "vite";

// Serves the renderer in dev and builds it for main to serve on its own scheme, see main.ts. It has no Node access, so a
// Node built-in imported by mistake gets Vite's empty browser stub and fails loudly at runtime; everything needing Node
// goes through the preload instead.
export default defineConfig({
    // The renderer's entry is src/index.html.
    root: path.join(import.meta.dirname, ".."),
    plugins: [
        react(),
        // package.ts copies the file next to the exe.
        license({
            thirdParty: {
                multipleVersions: true,
                output: path.join(import.meta.dirname, "../../target/THIRD-PARTY-NOTICES.txt")
            }
        })
    ],
    build: {
        outDir: "../target/electron/renderer",
        emptyOutDir: true,
        target: "chrome156",
        chunkSizeWarningLimit: Infinity
    }
});
