import {defineConfig} from "vite";

// Serves the renderer in dev and builds it for main to serve on its own scheme, see main.ts. It has no Node access, so a
// Node built-in imported by mistake gets Vite's empty browser stub and fails loudly at runtime; everything needing Node
// goes through the preload instead.
export default defineConfig({
    root: import.meta.dirname,
    build: {
        outDir: "../../target/electron/renderer",
        emptyOutDir: true,
        target: "chrome152"
    },
    esbuild: {
        // The project's tsconfig points JSX at gpuix; the renderer uses React DOM.
        jsxImportSource: "react"
    }
});
