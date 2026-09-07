import {builtinModules} from "node:module";

import {defineConfig} from "vite";

// Bundles the main process and the preload for a build, each as one ES module that keeps Electron and Node's own modules
// as imports. Vite itself is only imported on dev runs so it stays out too.
export default defineConfig({
    root: import.meta.dirname,
    // Not set automatically for a library-style build, and main.ts tells a built run from a dev run by it.
    define: {"process.env.NODE_ENV": JSON.stringify("production")},
    build: {
        outDir: "../../target/electron",
        // The renderer build lands in a subfolder of the same output, so this must not wipe it.
        emptyOutDir: false,
        target: "node24",
        ssr: true,
        lib: {
            entry: {main: "../main.ts", preload: "preload.ts"},
            formats: ["es"]
        },
        rollupOptions: {
            external: ["electron", "vite", ...builtinModules, ...builtinModules.map(name => `node:${name}`)],
            // Electron only loads an ES module preload from an .mjs file.
            output: {entryFileNames: "[name].mjs"}
        },
        chunkSizeWarningLimit: Infinity
    }
});
