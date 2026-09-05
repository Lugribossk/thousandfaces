import {TooltipProvider} from "@gpuix/react";
import {type App, connectTest} from "@gpuix/react/automation";
import {createTestRoot, type TestRenderer, type TestRoot} from "@gpuix/react/testing";
import type {ReactNode} from "react";
import {afterEach} from "vitest";

import {createDatabase, type Database, migrateDatabase} from "../src/db/Database.ts";
import {DatabaseProvider} from "../src/db/DatabaseProvider.ts";
import {openSqlite} from "../src/db/SqliteHandle.ts";
import {DialogProvider} from "../src/ui/Dialog.tsx";
import {ThemeProvider} from "../src/ui/theme/ThemeProvider.tsx";

let testRoot: TestRoot | undefined;

/** Renders the given UI headlessly and returns an automation App for driving it, plus the renderer for inspecting the rendered content. */
export const render = async (node: ReactNode): Promise<{app: App; renderer: TestRenderer}> => {
    testRoot = createTestRoot();
    testRoot.render(node);
    return {app: await connectTest(testRoot.renderer), renderer: testRoot.renderer};
};

afterEach(() => {
    testRoot?.unmount();
    testRoot = undefined;
});

export const createTestDatabase = async (): Promise<Database> => {
    const db = createDatabase(openSqlite(":memory:"));
    await migrateDatabase(db);
    return db;
};

export const TestProviders = ({db, children}: {db: Database; children: ReactNode}) => (
    <DatabaseProvider value={db}>
        <ThemeProvider mode="dark">
            <TooltipProvider>
                <DialogProvider>{children}</DialogProvider>
            </TooltipProvider>
        </ThemeProvider>
    </DatabaseProvider>
);
