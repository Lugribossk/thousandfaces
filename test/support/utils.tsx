import {render as renderDom, type RenderResult} from "@testing-library/react";
import {userEvent, type UserEvent} from "@testing-library/user-event";
import type {ReactNode} from "react";

import {createDatabase, type Database, migrateDatabase} from "../../src/db/Database.ts";
import {openSqlite} from "../../src/db/SqliteHandle.ts";
import {ThemeProvider} from "../../src/ui/theme/ThemeProvider.tsx";
import {builtinThemes} from "../../src/ui/theme/themeDefinition.ts";

/**
 * Renders the given UI under the app's providers, in jsdom, and returns Testing Library's queries plus a user for
 * clicking and typing. Test files that render need `// @vitest-environment jsdom` at the top.
 */
export const render = (node: ReactNode): RenderResult & {user: UserEvent} => {
    const result = renderDom(<ThemeProvider definition={builtinThemes[0]!}>{node}</ThemeProvider>);
    return {...result, user: userEvent.setup()};
};

export const createTestDatabase = async (): Promise<Database> => {
    const db = createDatabase(openSqlite(":memory:"));
    await migrateDatabase(db);
    return db;
};
