import {CompiledQuery, type Kysely, sql} from "kysely";

export const up = async (db: Kysely<unknown>): Promise<void> => {
    await db.executeQuery(CompiledQuery.raw("PRAGMA page_size = 8192"));
    await db.executeQuery(CompiledQuery.raw("PRAGMA journal_mode = WAL"));
    await db.executeQuery(CompiledQuery.raw("PRAGMA auto_vacuum = INCREMENTAL"));

    await db.transaction().execute(async tx => {
        const uuid = sql`(uuid4())`;
        const now = sql`(datetime('subsec'))`;
        const end = sql`without rowid, strict`;

        await tx.schema
            .createTable("character")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("name", "text", col => col.notNull())
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .modifyEnd(end)
            .execute();
    });
};

export const down = async (db: Kysely<unknown>): Promise<void> => {
    await db.transaction().execute(async tx => {
        await tx.schema.dropTable("character").execute();
    });
};
