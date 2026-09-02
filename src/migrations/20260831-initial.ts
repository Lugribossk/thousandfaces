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
            .createTable("image")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("mime_type", "text", col => col.notNull())
            .addColumn("width", "integer", col => col.notNull())
            .addColumn("height", "integer", col => col.notNull())
            .addColumn("data", "blob", col => col.notNull())
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            // Not "without rowid" since the blob data is far larger than the page size, which makes rowid storage more efficient.
            .modifyEnd(sql`strict`)
            .execute();

        await tx.schema
            .createTable("character")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("name", "text", col => col.notNull())
            .addColumn("prompt", "text", col => col.notNull())
            .addColumn("first_message", "text", col => col.notNull())
            .addColumn("avatar_image_id", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("character_image_fk", ["avatar_image_id"], "image", ["id"], fk =>
                fk.onDelete("set null")
            )
            .modifyEnd(end)
            .execute();
        await tx.schema
            .createIndex("character_avatar_image_id_idx")
            .on("character")
            .column("avatar_image_id")
            .execute();

        await tx.schema
            .createTable("conversation")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("name", "text", col => col.notNull())
            .addColumn("prompt", "text", col => col.notNull())
            .addColumn("character_id", "text", col => col.notNull())
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("conversation_character_fk", ["character_id"], "character", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .modifyEnd(end)
            .execute();
        await tx.schema
            .createIndex("conversation_character_id_idx")
            .on("conversation")
            .column("character_id")
            .execute();

        await tx.schema
            .createTable("message")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("role", "text", col => col.notNull())
            .addColumn("parent_id", "text")
            .addColumn("conversation_id", "text", col => col.notNull())
            .addColumn("thinking", "text")
            .addColumn("content", "text")
            .addColumn("completed_at", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("message_parent_fk", ["parent_id"], "message", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .addForeignKeyConstraint("message_conversation_fk", ["conversation_id"], "conversation", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .modifyEnd(end)
            .execute();
        await tx.schema
            .createIndex("message_conversation_id_created_at_idx")
            .on("message")
            .columns(["conversation_id", "created_at"])
            .execute();
        await tx.schema.createIndex("message_parent_id_idx").on("message").column("parent_id").execute();

        await tx.schema
            .createTable("memory")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("source_message_id", "text")
            .addColumn("content", "text", col => col.notNull())
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("memory_message_fk", ["source_message_id"], "message", ["id"], fk =>
                fk.onDelete("set null")
            )
            .modifyEnd(end)
            .execute();
        await tx.schema.createIndex("memory_source_message_id_idx").on("memory").column("source_message_id").execute();
    });
};

export const down = async (db: Kysely<unknown>): Promise<void> => {
    await db.transaction().execute(async tx => {
        await tx.schema.dropTable("memory").execute();
        await tx.schema.dropTable("message").execute();
        await tx.schema.dropTable("conversation").execute();
        await tx.schema.dropTable("character").execute();
        await tx.schema.dropTable("image").execute();
    });
};
