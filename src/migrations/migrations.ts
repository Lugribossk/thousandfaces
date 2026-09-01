import type {Migration} from "kysely/migration";

import * as initial from "./20260831-initial.ts";

/**
 * Every migration by name, imported statically so they end up in the compiled executable,
 * which cannot scan this folder at runtime. Add new migration files here; a test checks the list.
 */
export const migrations: Record<string, Migration> = {
    "20260831-initial": initial
};
