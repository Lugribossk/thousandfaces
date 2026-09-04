await Bun.build({
    entrypoints: [`src/main.tsx`],
    minify: true,
    format: "esm",
    define: {
        "process.env.NODE_ENV": JSON.stringify("production")
    },
    compile: {
        target: "bun-windows-x64-baseline",
        outfile: `target/dist/thousandfaces`,
        windows: {
            hideConsole: true,
            // icon: `${src}/icon.ico`,
            title: "hello world"
            // version: "1.0.0.0",
            // description: `test`,
            // copyright: `test`,
            // publisher: "test"
        }
    },
    bytecode: true
});

console.log("Build complete");
