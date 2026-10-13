import {CompiledQuery, type Kysely, sql} from "kysely";

import {defaultImmersionPrompt, defaultRoleplayPrompt, defaultSnippets} from "../prompt/promptTextDefaults.ts";
import {builtinThemes} from "../ui/theme/themeDefinition.ts";

const isProduction = process.env.NODE_ENV === "production";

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
            .addColumn("subtitle", "text", col => col.notNull().defaultTo(""))
            .addColumn("prompt", "text", col => col.notNull())
            .addColumn("scenario", "text", col => col.notNull().defaultTo(""))
            .addColumn("examples", "text", col => col.notNull().defaultTo(""))
            .addColumn("creator_notes", "text", col => col.notNull().defaultTo(""))
            .addColumn("card", "text")
            .addColumn("avatar_image_id", "text")
            .addColumn("voice_mode", "text", col => col.notNull().defaultTo("none"))
            .addColumn("voice_instructions", "text", col => col.notNull().defaultTo(""))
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
            .createTable("voice_sample")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("character_id", "text", col => col.notNull().unique())
            .addColumn("name", "text", col => col.notNull())
            .addColumn("data", "blob", col => col.notNull())
            .addColumn("transcript", "text", col => col.notNull().defaultTo(""))
            .addColumn("duration_seconds", "real", col => col.notNull())
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("voice_sample_character_fk", ["character_id"], "character", ["id"], fk =>
                fk.onDelete("cascade")
            )
            // Rowid storage like the image table, since the clip is far larger than a page.
            .modifyEnd(sql`strict`)
            .execute();

        await tx.schema
            .createTable("character_image")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("character_id", "text", col => col.notNull())
            .addColumn("image_id", "text", col => col.notNull())
            .addColumn("keyword", "text", col => col.notNull())
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("character_image_character_fk", ["character_id"], "character", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .addForeignKeyConstraint("character_image_image_fk", ["image_id"], "image", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .modifyEnd(end)
            .execute();
        await tx.schema
            .createIndex("character_image_character_id_idx")
            .on("character_image")
            .column("character_id")
            .execute();
        await tx.schema.createIndex("character_image_image_id_idx").on("character_image").column("image_id").execute();

        await tx.schema
            .createTable("greeting")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("character_id", "text", col => col.notNull())
            .addColumn("position", "integer", col => col.notNull())
            .addColumn("content", "text", col => col.notNull())
            .addColumn("image_id", "text")
            .addColumn("image_alt", "text", col => col.notNull().defaultTo(""))
            .addColumn("image_url", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("greeting_character_fk", ["character_id"], "character", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .addForeignKeyConstraint("greeting_image_fk", ["image_id"], "image", ["id"], fk => fk.onDelete("set null"))
            .modifyEnd(end)
            .execute();
        await tx.schema.createIndex("greeting_character_id_idx").on("greeting").column("character_id").execute();
        await tx.schema.createIndex("greeting_image_id_idx").on("greeting").column("image_id").execute();

        await tx.schema
            .createTable("lorebook")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("name", "text", col => col.notNull())
            .addColumn("description", "text", col => col.notNull().defaultTo(""))
            .addColumn("raw", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .modifyEnd(end)
            .execute();

        await tx.schema
            .createTable("lore_entry")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("lorebook_id", "text", col => col.notNull())
            .addColumn("keys", "text", col => col.notNull().defaultTo("[]"))
            .addColumn("secondary_keys", "text", col => col.notNull().defaultTo("[]"))
            .addColumn("selective_logic", "text", col => col.notNull().defaultTo("and_any"))
            .addColumn("content", "text", col => col.notNull().defaultTo(""))
            .addColumn("comment", "text", col => col.notNull().defaultTo(""))
            .addColumn("constant", "integer", col => col.notNull().defaultTo(0))
            .addColumn("enabled", "integer", col => col.notNull().defaultTo(1))
            .addColumn("use_regex", "integer", col => col.notNull().defaultTo(0))
            .addColumn("order", "integer", col => col.notNull().defaultTo(100))
            .addColumn("raw", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("lore_entry_lorebook_fk", ["lorebook_id"], "lorebook", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .modifyEnd(end)
            .execute();
        await tx.schema.createIndex("lore_entry_lorebook_id_idx").on("lore_entry").column("lorebook_id").execute();

        // Which lorebooks a character's conversations draw on. A book can be linked to several characters.
        await tx.schema
            .createTable("character_lorebook")
            .addColumn("character_id", "text", col => col.notNull())
            .addColumn("lorebook_id", "text", col => col.notNull())
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addPrimaryKeyConstraint("character_lorebook_pk", ["character_id", "lorebook_id"])
            .addForeignKeyConstraint("character_lorebook_character_fk", ["character_id"], "character", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .addForeignKeyConstraint("character_lorebook_lorebook_fk", ["lorebook_id"], "lorebook", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .modifyEnd(end)
            .execute();
        await tx.schema
            .createIndex("character_lorebook_lorebook_id_idx")
            .on("character_lorebook")
            .column("lorebook_id")
            .execute();

        await tx.schema
            .createTable("persona")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("name", "text", col => col.notNull())
            .addColumn("description", "text", col => col.notNull().defaultTo(""))
            .addColumn("avatar_image_id", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("persona_image_fk", ["avatar_image_id"], "image", ["id"], fk =>
                fk.onDelete("set null")
            )
            .modifyEnd(end)
            .execute();
        await tx.schema.createIndex("persona_avatar_image_id_idx").on("persona").column("avatar_image_id").execute();

        await tx.schema
            .createTable("conversation")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("name", "text", col => col.notNull())
            .addColumn("prompt", "text", col => col.notNull())
            .addColumn("temperature", "real")
            .addColumn("sampling_params", "text")
            .addColumn("character_id", "text", col => col.notNull())
            .addColumn("persona_id", "text")
            .addColumn("immersion_prompt", "text", col => col.notNull().defaultTo(""))
            .addColumn("reminder_prompt", "text", col => col.notNull().defaultTo(""))
            .addColumn("thinking_prefill", "text", col => col.notNull().defaultTo(""))
            .addColumn("language", "text", col => col.notNull().defaultTo(""))
            .addColumn("read_aloud", "integer", col => col.notNull().defaultTo(0))
            .addColumn("active_leaf_id", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("conversation_character_fk", ["character_id"], "character", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .addForeignKeyConstraint("conversation_persona_fk", ["persona_id"], "persona", ["id"], fk =>
                fk.onDelete("set null")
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
        await tx.schema.createIndex("conversation_persona_id_idx").on("conversation").column("persona_id").execute();
        await tx.schema
            .createIndex("conversation_active_leaf_id_idx")
            .on("conversation")
            .column("active_leaf_id")
            .execute();

        await tx.schema
            .createTable("connection")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("name", "text", col => col.notNull())
            .addColumn("type", "text", col => col.notNull().defaultTo("text"))
            .addColumn("provider", "text", col => col.notNull())
            .addColumn("base_url", "text")
            .addColumn("model", "text")
            .addColumn("api_key", "text")
            .addColumn("voice", "text")
            .addColumn("thinking", "integer", col => col.notNull().defaultTo(1))
            .addColumn("vision", "integer", col => col.notNull().defaultTo(0))
            .addColumn("managed", "text")
            .addColumn("model_tier", "text")
            .addColumn("server_path", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .modifyEnd(end)
            .execute();

        await tx.schema
            .createTable("model_profile")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("name", "text", col => col.notNull())
            .addColumn("pattern", "text", col => col.notNull())
            .addColumn("roleplay_prompt", "text", col => col.notNull())
            .addColumn("immersion_prompt", "text", col => col.notNull().defaultTo(""))
            .addColumn("thinking_prefill", "text", col => col.notNull().defaultTo(""))
            .addColumn("temperature", "real")
            .addColumn("sampling_params", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .modifyEnd(end)
            .execute();

        await tx.schema
            .createTable("prompt_snippet")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("name", "text", col => col.notNull())
            .addColumn("why", "text", col => col.notNull().defaultTo(""))
            .addColumn("content", "text", col => col.notNull())
            .addColumn("exclusive_group", "text")
            .addColumn("position", "text", col => col.notNull().defaultTo("system"))
            .addColumn("sort_order", "integer", col => col.notNull().defaultTo(0))
            .addColumn("default_on", "integer", col => col.notNull().defaultTo(0))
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
            .addColumn("active_tts_connection_id", "text")
            .addColumn("volume", "real", col => col.notNull().defaultTo(1))
            .addColumn("theme_id", "text")
            .addColumn("language", "text", col => col.notNull().defaultTo("en"))
            .addColumn("log_level", "text", col => col.notNull().defaultTo("warning"))
            .addForeignKeyConstraint("setting_connection_fk", ["active_connection_id"], "connection", ["id"], fk =>
                fk.onDelete("set null")
            )
            .addForeignKeyConstraint(
                "setting_tts_connection_fk",
                ["active_tts_connection_id"],
                "connection",
                ["id"],
                fk => fk.onDelete("set null")
            )
            .addForeignKeyConstraint("setting_theme_fk", ["theme_id"], "theme", ["id"], fk => fk.onDelete("set null"))
            .modifyEnd(sql`strict`)
            .execute();

        await tx.schema
            .createTable("theme")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("name", "text", col => col.notNull())
            .addColumn("definition", "text", col => col.notNull())
            .addColumn("builtin", "integer", col => col.notNull().defaultTo(0))
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .modifyEnd(end)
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
            .addColumn("attachment_image_id", "text")
            .addColumn("shown_image_id", "text")
            .addColumn("completed_at", "text")
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("message_parent_fk", ["parent_id"], "message", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .addForeignKeyConstraint("message_attachment_image_fk", ["attachment_image_id"], "image", ["id"], fk =>
                fk.onDelete("set null")
            )
            .addForeignKeyConstraint("message_shown_image_fk", ["shown_image_id"], "image", ["id"], fk =>
                fk.onDelete("set null")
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
        await tx.schema.createIndex("message_connection_id_idx").on("message").column("connection_id").execute();
        await tx.schema
            .createIndex("message_attachment_image_id_idx")
            .on("message")
            .column("attachment_image_id")
            .execute();
        await tx.schema.createIndex("message_shown_image_id_idx").on("message").column("shown_image_id").execute();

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

        await tx.schema
            .createTable("summary")
            .addColumn("id", "text", col => col.notNull().primaryKey().defaultTo(uuid))
            .addColumn("conversation_id", "text", col => col.notNull())
            .addColumn("anchor_message_id", "text", col => col.notNull())
            .addColumn("content", "text", col => col.notNull())
            .addColumn("created_at", "text", col => col.notNull().defaultTo(now))
            .addForeignKeyConstraint("summary_conversation_fk", ["conversation_id"], "conversation", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .addForeignKeyConstraint("summary_anchor_message_fk", ["anchor_message_id"], "message", ["id"], fk =>
                fk.onDelete("cascade")
            )
            .modifyEnd(end)
            .execute();
        await tx.schema.createIndex("summary_conversation_id_idx").on("summary").column("conversation_id").execute();
        await tx.schema
            .createIndex("summary_anchor_message_id_idx")
            .on("summary")
            .column("anchor_message_id")
            .execute();

        await tx.schema
            .createTable("token_calibration")
            .addColumn("model", "text", col => col.notNull().primaryKey())
            .addColumn("chars_per_token", "real", col => col.notNull())
            .addColumn("samples", "integer", col => col.notNull().defaultTo(0))
            .addColumn("updated_at", "text", col => col.notNull().defaultTo(now))
            .modifyEnd(end)
            .execute();

        // The built-in themes. Their creation times are spaced so the fallback order is stable.
        for (const [index, theme] of builtinThemes.entries()) {
            const {name, ...definition} = theme;
            await sql`insert into theme (name, definition, builtin, created_at)
                values (${name}, ${JSON.stringify(definition)}, 1, datetime('now', ${`+${index} seconds`}, 'subsec'))`.execute(
                tx
            );
        }
        // No connection yet, the app asks the user to set one up first, and no theme until the first start picks one to
        // match the system's light or dark preference, see renderer.tsx.
        await sql`insert into setting (id, log_level) values (1, ${isProduction ? "warning" : "info"})`.execute(tx);
        // The one persona every database starts with. Renaming it is how most people give the user their own name.
        await sql`insert into persona (name) values ('User')`.execute(tx);

        // Profiles for common model families with the sampling settings their vendors recommend, plus a min_p floor for
        // Gemma that cuts the improbable tail top_p and top_k let through at temperature 1. The prompts are the same
        // for all of them to begin with; they are profile settings since what keeps a model in the story differs. Kimi's
        // newer models fix their sampling parameters and reject a temperature, so that profile only carries the prompts.
        // The Default profile matches anything with its single-character pattern, so it only applies when no longer,
        // more specific pattern does, and it gives unmatched models the standard prompts instead of empty fields.
        // A second apart, since the settings page lists profiles by when they were created.
        await sql`insert into model_profile (name, pattern, roleplay_prompt, immersion_prompt, temperature, sampling_params, created_at) values
            ('Gemma 4', 'gemma-4*', ${defaultRoleplayPrompt}, ${defaultImmersionPrompt}, 1.0, '{"top_k": 64, "top_p": 0.95, "min_p": 0.03}', datetime('subsec', '-6 seconds')),
            ('Qwen 3', '*qwen3*', ${defaultRoleplayPrompt}, ${defaultImmersionPrompt}, 0.6, '{"top_k": 20, "top_p": 0.95, "min_p": 0}', datetime('subsec', '-5 seconds')),
            ('DeepSeek', 'deepseek*', ${defaultRoleplayPrompt}, ${defaultImmersionPrompt}, 1.3, null, datetime('subsec', '-4 seconds')),
            ('Kimi', '*kimi*', ${defaultRoleplayPrompt}, ${defaultImmersionPrompt}, null, null, datetime('subsec', '-3 seconds')),
            ('GLM', '*glm*', ${defaultRoleplayPrompt}, ${defaultImmersionPrompt}, 1.0, '{"top_p": 0.95}', datetime('subsec', '-2 seconds')),
            ('Default', '*', ${defaultRoleplayPrompt}, ${defaultImmersionPrompt}, null, null, datetime('subsec', '-1 seconds'))`.execute(
            tx
        );

        for (const [index, snippet] of defaultSnippets.entries()) {
            await sql`insert into prompt_snippet (name, why, content, exclusive_group, position, sort_order, default_on)
                values (${snippet.name}, ${snippet.why}, ${snippet.content}, ${snippet.group ?? null},
                    ${snippet.position ?? "system"}, ${index}, ${snippet.defaultOn ? 1 : 0})`.execute(tx);
        }
    });
};

export const down = async (db: Kysely<unknown>): Promise<void> => {
    await db.transaction().execute(async tx => {
        await tx.schema.dropTable("token_calibration").execute();
        await tx.schema.dropTable("summary").execute();
        await tx.schema.dropTable("memory").execute();
        await tx.schema.dropTable("message").execute();
        await tx.schema.dropTable("setting").execute();
        await tx.schema.dropTable("prompt_snippet").execute();
        await tx.schema.dropTable("theme").execute();
        await tx.schema.dropTable("model_profile").execute();
        await tx.schema.dropTable("connection").execute();
        await tx.schema.dropTable("conversation").execute();
        await tx.schema.dropTable("persona").execute();
        await tx.schema.dropTable("character_lorebook").execute();
        await tx.schema.dropTable("lore_entry").execute();
        await tx.schema.dropTable("lorebook").execute();
        await tx.schema.dropTable("greeting").execute();
        await tx.schema.dropTable("character_image").execute();
        await tx.schema.dropTable("voice_sample").execute();
        await tx.schema.dropTable("character").execute();
        await tx.schema.dropTable("image").execute();
    });
};
