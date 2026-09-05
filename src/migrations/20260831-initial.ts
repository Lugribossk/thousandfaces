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
            .addColumn("scenario", "text", col => col.notNull().defaultTo(""))
            .addColumn("examples", "text", col => col.notNull().defaultTo(""))
            .addColumn("greetings", "text", col => col.notNull().defaultTo("[]"))
            .addColumn("card", "text")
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
            .addColumn("temperature", "real")
            .addColumn("sampling_params", "text")
            .addColumn("character_id", "text", col => col.notNull())
            .addColumn("active_leaf_id", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("conversation_character_fk", ["character_id"], "character", ["id"], fk =>
                fk.onDelete("cascade")
            )
            // SQLite only resolves the referenced table when rows are written, so the message table can come later.
            .addForeignKeyConstraint("conversation_active_leaf_fk", ["active_leaf_id"], "message", ["id"], fk =>
                fk.onDelete("set null")
            )
            .modifyEnd(end)
            .execute();
        await tx.schema
            .createIndex("conversation_character_id_idx")
            .on("conversation")
            .column("character_id")
            .execute();

        await tx.schema
            .createTable("connection")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("name", "text", col => col.notNull())
            .addColumn("provider", "text", col => col.notNull())
            .addColumn("base_url", "text")
            .addColumn("model", "text")
            .addColumn("api_key", "text")
            .addColumn("thinking", "integer", col => col.notNull().defaultTo(1))
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .modifyEnd(end)
            .execute();

        await tx.schema
            .createTable("model_profile")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("name", "text", col => col.notNull())
            .addColumn("pattern", "text", col => col.notNull())
            .addColumn("prompt", "text", col => col.notNull())
            .addColumn("temperature", "real")
            .addColumn("sampling_params", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .modifyEnd(end)
            .execute();

        await tx.schema
            .createTable("setting")
            .addColumn("id", "integer", col =>
                col
                    .notNull()
                    .primaryKey()
                    // The check keeps the settings a single row.
                    .check(sql`id = 1`)
            )
            .addColumn("active_connection_id", "text")
            .addColumn("color_scheme", "text", col => col.notNull().defaultTo("dark"))
            .addForeignKeyConstraint("setting_connection_fk", ["active_connection_id"], "connection", ["id"], fk =>
                fk.onDelete("set null")
            )
            .modifyEnd(sql`strict`)
            .execute();

        await tx.schema
            .createTable("message")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("role", "text", col => col.notNull())
            .addColumn("parent_id", "text")
            .addColumn("conversation_id", "text", col => col.notNull())
            .addColumn("thinking", "text")
            .addColumn("content", "text")
            .addColumn("error", "text")
            .addColumn("connection_id", "text")
            .addColumn("model", "text")
            .addColumn("prompt_tokens", "integer")
            .addColumn("completion_tokens", "integer")
            .addColumn("completed_at", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("message_parent_fk", ["parent_id"], "message", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .addForeignKeyConstraint("message_conversation_fk", ["conversation_id"], "conversation", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .addForeignKeyConstraint("message_connection_fk", ["connection_id"], "connection", ["id"], fk =>
                fk.onDelete("set null")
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
            .addColumn("character_id", "text", col => col.notNull())
            .addColumn("source_message_id", "text")
            .addColumn("content", "text", col => col.notNull())
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("memory_character_fk", ["character_id"], "character", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .addForeignKeyConstraint("memory_message_fk", ["source_message_id"], "message", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .modifyEnd(end)
            .execute();
        await tx.schema.createIndex("memory_character_id_idx").on("memory").column("character_id").execute();
        await tx.schema.createIndex("memory_source_message_id_idx").on("memory").column("source_message_id").execute();

        // Seed a local llama.cpp connection and a dummy for when no LLM is available, with the local one active.
        const llamacppId = crypto.randomUUID();
        await sql`insert into connection (id, name, provider, base_url)
            values (${llamacppId}, 'Local llama.cpp', 'llamacpp', 'http://localhost:9931')`.execute(tx);
        await sql`insert into connection (name, provider) values ('Dummy', 'faux')`.execute(tx);
        await sql`insert into setting (id, active_connection_id) values (1, ${llamacppId})`.execute(tx);

        // Profiles for common model families with the sampling settings their vendors recommend.
        await sql`insert into model_profile (name, pattern, prompt, temperature, sampling_params) values
            ('Gemma 4', 'gemma-4*', 'You are taking part in a roleplay. Stay in character and write in prose.', 1.0,
                '{"top_k": 64, "top_p": 0.95}'),
            ('Qwen 3', '*qwen3*', 'You are taking part in a roleplay. Stay in character and write in prose.', 0.6,
                '{"top_k": 20, "top_p": 0.95, "min_p": 0}'),
            ('DeepSeek', 'deepseek*', 'You are taking part in a roleplay. Stay in character and write in prose.', 1.3,
                null)`.execute(tx);
    });
};

export const down = async (db: Kysely<unknown>): Promise<void> => {
    await db.transaction().execute(async tx => {
        await tx.schema.dropTable("memory").execute();
        await tx.schema.dropTable("message").execute();
        await tx.schema.dropTable("setting").execute();
        await tx.schema.dropTable("model_profile").execute();
        await tx.schema.dropTable("connection").execute();
        await tx.schema.dropTable("conversation").execute();
        await tx.schema.dropTable("character").execute();
        await tx.schema.dropTable("image").execute();
    });
};
