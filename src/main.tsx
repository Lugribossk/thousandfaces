import {dlopen, FFIType} from "bun:ffi";

import {render} from "@gpuix/react";

import {createDb, migrateDb} from "./db/db.ts";

if (process.platform === "win32") {
    const user32 = dlopen("user32.dll", {
        SetProcessDpiAwarenessContext: {args: [FFIType.i64], returns: FFIType.bool}
    });
    // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
    user32.symbols.SetProcessDpiAwarenessContext(-4);
}

const db = createDb("target/db.sqlite");
await migrateDb(db.query);

const App = () => {
    return <text>hello world</text>;
};

render(<App />, {
    title: "hello world",
    width: 800,
    height: 600
});
