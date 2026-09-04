# Research: Orb

Surveyed repo: `C:\Code\chat\Orb` (GitHub `OrbFrontend/Orb`). Paths below are relative to that repo.

## 1. Overview

- Self-described "Dynamic RP Frontend": a roleplay/creative-writing chat client whose distinguishing idea is a
  three-pass generation pipeline (Director -> Writer -> Editor) that steers style before generation and
  programmatically audits/patches the reply afterwards (`README.md`, `docs/architecture/kv-cache.md`).
- Stack: Python 3.11 FastAPI + aiosqlite backend, vanilla ES-module frontend (no framework), SSE streaming.
  Talks to any OpenAI-compatible chat endpoint; optional llama.cpp native text-completion transport.
- Size: ~250 backend Python files (56 migrations), ~68 frontend JS modules, ~190 test files, ~45 doc pages.
  Layered architecture enforced by a test (`tests/unit/test_backend_layers.py`; layers in `AGENTS.md`).
- Maturity: actively developed, feature-rich, documented per feature under `docs/features/`. Single-user, local.

## 2. Character / persona model

Table `character_cards` (`backend/database/schema.py`): `name, description, personality, scenario, first_mes,
mes_example, creator_notes, system_prompt, post_history_instructions, tags(json), creator, character_version,
alternate_greetings(json), avatar_b64/avatar_mime, source_format ('manual'|'tavern_v1'|'tavern_v2'|'tavern_v3'),
world_id (linked lorebook), persona_lock_id, extensions(json), workflow_state(json)`.

- Mirrors Character Card V2 exactly; V3-only fields (`nickname, group_only_greetings, assets, source, ...`) are
  parked under `extensions.orb.v3` and rehydrated on export (`backend/features/cards/parsing.py`).
- Import: PNG with `ccv3` or `chara` tEXt chunk (first chunk wins, not last; see `first_text_chunk`), or JSON via
  the internet browser (`backend/features/cards/downloader.py`: chub.ai, chararc, botbooru, wyvern.chat).
  Stable identity: exported PNGs carry an extra `orb_id` tEXt chunk; without it the id is a UUIDv5 of the PNG
  SHA-256, so re-importing the same file is idempotent and relinks existing conversations
  (`backend/api/routes/characters.py` `api_import_character`).
- Export: V3 PNG with a V2 legacy chunk; linked World embedded as `character_book`, authored entries only by default
  (`?world_view=effective` opts into agent-edited state).
- Embedded `character_book` on import becomes a World (reused by name if it exists) and is linked via `world_id`.
- Greetings: `first_mes` becomes the root assistant message; each alternate greeting becomes a sibling root message
  (parent_id NULL, turn_index 0) so "swipes" are just branches (`insert_alternate_greeting_swipes`). Greetings with
  inline macros keep their raw template in a per-message slot and re-roll on every fetch until the first user
  message freezes them (`reroll_unfrozen_greetings`).
- Example dialogue: `mes_example` with `<START>` replaced by `## Example Dialogue` headings.
- Card-embedded extensions Orb defines: `extensions.orb.fragments` (Director mood/interactive fragments that travel
  with the card, validated and capped on import, `docs/features/card-fragments.md`), `extensions.orb.public_profile`
  (appearance/role summary used to describe this character to other characters in a group), TTS voice in
  `workflow_state`.
- Character expressions: table `character_expressions (character_card_id, label, data_b64)`, 28 go-emotions labels,
  uploaded as a zip; a local CPU classifier picks the sprite for the latest reply.
- User personas: table `user_personas (name, description, avatar_color)`. Resolution order: conversation pin ->
  character pin -> global default (`backend/pipeline/predicates.py` `resolve_persona_id`). Sending a message auto-pins
  the persona on the conversation so later default changes do not alter old chats (`docs/features/persona-pinning.md`).

## 3. Chat features

- Branching tree: `messages.parent_id` + `conversations.active_leaf_id`. The active path is the root->leaf walk;
  siblings give `branch_count/branch_index/prev/next` for swipe UI (`backend/database/queries/messages.py`).
  Switching branch sets the leaf to the deepest most-recent descendant.
- Regenerate = new sibling assistant message. Super-regenerate = same, but the previous reply is passed as a draft
  with an instruction to take a substantially different approach (`docs/features/super-regenerate.md`).
- Magic rewrite = sibling generated with a user-supplied direction ("more terse", "fix asterisks").
- Edit in place (`/edit`) vs fork-edit (`/fork-edit`: edited user message becomes a sibling and a fresh reply
  streams). Edits are serialized against an in-flight stream with a per-conversation lock.
- Continue (`/continue`): generate a reply for the current trailing user message without persisting a new one.
- Delete removes the message, all its siblings and descendants, with a preview endpoint that counts what goes.
- Checkpoint: copies the active path (plus director state and inspector logs) into a new conversation.
- Compress history: LLM summary of everything except the last 2/4/6/8 messages, user-editable, then a new
  conversation seeded with the summary as the first assistant message plus the kept tail
  (`backend/api/routes/conversations.py` `api_summarize_conversation`, `api_compress_conversation`).
- Group chats: `group_members` table (speaker_key, character_card_id, display_name, public_profile_override,
  card_sheet_override, member_kind character|narrator, sort_order, muted, active). Turn modes manual / round_robin /
  director-chosen, `group_max_speakers`, three context modes (private perspective, shared dossier, classic card
  swap). Messages carry `speaker_member_id` and `exchange_id`. Forks of a group share a `group_root_id` family
  (`docs/features/group-chats.md`, `docs/architecture/group-chats.md`).
- Stop generation via abort token; `last_accessed_at` on conversations; per-message `writer_draft` keeps the
  pre-Editor text so the user can diff or re-run the local rewriter.
- Attachments: `user_attachments` (images sent as `image_url` parts) and `workflow_attachments` (generated
  images/audio, with variants via `parent_attachment_id`/`active_sibling_id`, LRU byte budget and eviction).
- Inspector per turn (`conversation_logs`): tool calls, injected block, reasoning text per pass, latency, feedback.
- Autocomplete of the user's draft with a small local GGUF model (`/autocomplete`).
- No impersonation endpoint (the model writing the user's turn) was found.

## 4. Prompt construction

`backend/inference/prompt_builder.py` `build_prefix` and `backend/pipeline/passes/writer.py` `build_writer_content`.

System message, in order: global `shared_system_prompt` + model-config `system_prompt` (card `system_prompt`
replaces both unless `prevent_prompt_overrides`; `resolve_char_context` in
`backend/database/queries/character_cards.py`), `## Character: {name}`, description + personality, constant lorebook
block (`## Lorebook`, plus `## Dynamic World State`), `## Scenario`, `## Example Dialogue`, `## Additional
Instructions` (post_history_instructions frozen into the conversation row), `## User: {name}` + persona
description. Then chat history as normal messages (group replies prefixed `Name: `, consecutive assistant rows
merged).

Trailing user message for the Writer: group speaker header/sheet, per-card post-history, `**Lorebook**` block
(keyword/Director-activated entries), `**Scene Direction**` block (Director output), "no tool calls" notice, length
nudge, the actual user text, then `**Lorebook (Depth)**` block (constant + at_depth entries), then "write as X only".

- KV-cache discipline is the organizing principle: system + history are built once per turn into an immutable
  `CachedBase` (`backend/inference/cached_call.py`) and every pass appends only a tail. Anything per-turn (lore,
  direction, tool catalogs) must live in the tail. Random macros in prefix fields are seeded by conversation id so
  bytes stay stable (`conversations.macro_seed`). Reasoning on/off and tool rendering create separate "cache lanes"
  (`docs/architecture/kv-cache.md`).
- Macros (`backend/core/macros.py`): `{{user}} {{char}} {{cast}} {{roll::NdM}} {{random::a::b}} {{pick::}}
  {{time}} {{date}} {{// comment}}`; backticked spans are literal. Two resolution levels: `resolve_prompt`
  (names only, for history) vs `resolve_message` (names + inline, for the live turn). Message content is stored
  with inline macros already fired, names left raw.
- Context budgeting: none. No history truncation or token budget; only a `/context-size` endpoint that reports a
  chars/4 estimate per component (`api_get_context_size`). Compress History is the manual remedy.
- Templates: no user-editable prompt template; headings are hardcoded. `{{char}}` in a group is the group title.

## 5. Memory / world info / lorebooks

Tables `worlds` and `lorebook_entries` (`backend/database/schema.py`); selection in `backend/inference/lorebook.py`.

- Entry: `name, content, keywords(json), secondary_keys(json), selective, case_insensitive, use_regex, constant,
  at_depth, priority, enabled, sort_order` + overlay columns (below).
- Activation: scan the last 6 messages, substring or regex, optional secondary-key AND. Constant entries go in the
  system prompt; constant + at_depth go after the user message; keyword hits go in the tail before the user
  message. Sorted priority DESC, sort_order, id for byte stability. Explicitly not implemented: recursion, token
  budget, probability, sticky/cooldown, inclusion groups, per-entry scan depth.
- Worlds are global toggles; a World linked to a character is enabled when that character's chat opens and the
  previously linked one disabled (`/activate`).
- Agentic lorebook: the Director gets a catalog (world name, entry names, up to 3 keywords each) and picks relevant
  entries by name in a forced `select_lorebook` tool call, unioned with a 2-message keyword scan.
- Dynamic Worlds: after a turn an agent step proposes add/revise/retract operations. Proposals are `world_changesets`
  rows (status pending/applied/rejected/stale/superseded/reverted, `operations`, `before_entries`, `after_entries`,
  source message ids, `base_revision` against `worlds.content_revision`). Applied changes create `entry_layer =
  'dynamic'` overlay rows with `overlay_action add|replace|suppress` and `supersedes_entry_id`; authored entries are
  never mutated, so undo and reset are cheap. Proposals go stale if the World or the source message changes
  (`backend/features/lorebook/changesets.py`, `docs/features/dynamic-worlds.md`).
- Direction notes: durable per-branch story facts (`direction_notes` table keyed by message id) recorded by an agent
  step or typed by the user, injected to Director and/or Writer. Notes follow the branch: regenerating hides notes
  from the abandoned path.
- Progressive fields: Director-maintained values that evolve turn by turn (trust, tension), stored per message in
  `messages.progressive_fields` and in `director_state`, rendered as `old -> new`.
- Summarisation: Compress History only (manual, produces a new conversation). No rolling summary, no vector memory.

## 6. Model and sampling settings

- `endpoints (url, api_key, proxy, completion_mode chat|text, active_model_config_id,
  agent_active_model_config_id)` and `model_configs (endpoint_id, model_name, system_prompt, temperature, min_p,
  top_k, top_p, repetition_penalty, max_tokens, role writer|agent, reasoning_effort, reasoning_effort_param,
  reasoning_effort_value, extra_headers, extra_body)`. A model config carries its own system prompt, so switching
  model switches the prompt too.
- Two lanes: Writer model and Agent model (Director/Editor/etc.), `agent_same_as_writer` flag; separate
  `agent_shared_system_prompt`.
- Reasoning: per-pass enable map and per-pass reasoning prefill text (`settings.reasoning_enabled_passes`,
  `reasoning_prefill_passes`); `reasoning_effort_param/value` lets the user name the provider's parameter.
- Provider quirk layer (`backend/inference/endpoint_profiles.py`): per URL-substring and per model, an allowlist of
  body keys, whether forced `tool_choice` is honored, whether to rewrite forced tool calls as strict
  `response_format` JSON schema. Learns at runtime (in-memory) which (endpoint, model) pairs reject `tool_choice`
  and retries once without it.
- No per-character or per-conversation sampling override. Settings are global; only prompt-ish fields
  (`character_scenario`, `post_history_instructions`, `character_name`) are frozen into `conversations`.
- Presets: see section 7 (they are whole-database snapshots, not sampler presets).

## 7. Import/export and interoperability

- Character cards: PNG V1/V2/V3 in, V3+V2 PNG out (section 2). Remote fetch from four card sites.
- Lorebooks: V2 `character_book` JSON import/export incl. SillyTavern field aliases (`key/keysecondary/comment/
  disable/position`), embedded card books become Worlds (`docs/features/lorebooks.md`).
- Backups and presets (`backend/features/presets/engine.py`, `backend/database/preset_schema.py`): snapshots are
  SQLite `.db` files containing selected domains (characters, chats, lorebooks, fragments, phrase_bank, documents,
  configs). Tables map to domains via cascade ownership; `SECRET_COLUMNS` / `SECRET_JSON_PATHS` are blanked when the
  configs domain is not exported; a coverage test fails if a new table or `*_key` column is unclassified. Apply
  (merge) vs Restore (replace domain); auto-backup before either, keep 10.
- ComfyUI workflow JSON / PNG metadata import for image generation.
- Expression packs as zip.

## 8. Data model worth borrowing

`backend/database/schema.py` is a single `CREATE_TABLES_SQL` string; migrations in `backend/database/migrations/`.

- `messages (id, conversation_id, role, content, writer_draft, turn_index, parent_id, progressive_fields,
  speaker_member_id, exchange_id, workflow_state)` with `conversations.active_leaf_id` — minimal branching model;
  greetings/alternates are root siblings.
- `conversations` freezes `character_name, character_scenario, post_history_instructions, persona_lock_id,
  macro_seed` at creation; character card is referenced by id but its description is read live.
- `character_cards` = CCv2 columns + `extensions` JSON for everything else.
- `worlds` / `lorebook_entries` with overlay columns, `world_changesets` for reviewable agent edits.
- `endpoints` + `model_configs` (1:N, role column) instead of one flat settings row.
- `user_attachments` vs `workflow_attachments` split; per-row free-form `workflow_state` JSON slot on
  conversations, cards, messages and members for feature-specific state without new columns.
- `conversation_logs` per turn for an inspector (tool calls, injected block, reasoning, latency).
- `database/models.py` TypedDict row shapes; `preset_schema.py` domain/secret classification with tests.

## 9. Anything else notable

- Director pass: forced tool call selects "mood fragments" (on/off style instructions with a negative prompt when
  switched off) and fills "interactive fragments" (string/list/progressive/feedback/direction_note) that render as a
  `**Scene Direction**` block (`docs/features/director.md`, `backend/inference/prompt_builder.py`).
- Editor pass: algorithmic detectors (`backend/analysis/detectors/`: phrase bank incl. regex, repetitive openers,
  POS-template repetition, contrastive negation "not X but Y", structural paragraph repetition, anti-echo of the
  user's quoted dialogue) produce numbered findings; the model patches by id or rewrites; length guard by words and
  paragraphs.
- Feedback fragments: OOC game-master notes to the user after a reply, shown in the inspector.
- Text-completion transport for llama.cpp (`/apply-template`, `/completion`, grammar-constrained tool JSON, prefill).
- Local CPU ML (`backend/inference/local_ml.py`, `local_models/`): prose "humanizer" rewriter, emotion classifier,
  image POV classifier, autocomplete GGUF; models downloaded on demand.
- TTS: dialogue extracted locally from quotes, per-character voice, adapters for Edge, OpenAI speech, Kokoro, Fish,
  ElevenLabs (`backend/workflows/tts/`).
- Image generation: agent writes a scene prompt, ComfyUI (imported API graph with slot mapping) or OpenAI-style
  image APIs, styles + per-character appearance prompts + reference images, reroll/regenerate/rehydrate variants
  (`backend/workflows/image_gen/`).
- Workflows are a plugin-ish layer with hooks, registry and enablement (`backend/workflows/registry.py`,
  `docs/architecture/secondary-workflow.md`).
- Document mode: freeform editor with cursor-position continuation, raw or `### USER:`-style assisted prompting,
  same auditors (`documents` table).
- Homepage stats (`generated_chars`, `backend/api/routes/stats.py`), mobile layout, per-conversation stream lock.

## 10. Verdict: ideas most worth borrowing

1. Branching via `parent_id` + `active_leaf_id`, with alternate greetings as root siblings — one mechanism covers
   swipes, regenerate, fork-edit and greetings, and the sibling-index query is trivial.
2. Character Card V2/V3 PNG import/export with a stable id chunk and SHA-based fallback id — interoperability with
   the whole card ecosystem and idempotent re-import for free.
3. Persona resolution chain (conversation pin -> character pin -> default) with auto-pin on first send — keeps old
   chats stable when the default persona changes; fits thousandfaces' "freeze into the conversation" pattern.
4. Compress History as "summary + kept tail in a new conversation" — simplest useful memory feature, no rolling
   state to get wrong, user reviews the summary first.
5. Lorebook with constant / keyword / at-depth placement, priority and stable ordering, and a
   `character_book` importer — a small, well-bounded world-info implementation that skips the SillyTavern long tail.
6. Overlay-based agent edits (`entry_layer`, `overlay_action`, `supersedes_entry_id`) plus a reviewable changeset
   table — lets an LLM propose memory updates without ever destroying user-authored data.
7. `model_configs` per endpoint with a `role` column and an agent lane distinct from the writer lane — the natural
   home for "cheap model does bookkeeping, big model writes".
8. Prefix-stable prompt layout (stable system + history, all per-turn material in the trailing message; seeded
   random macros) — directly lowers cost with prompt-caching providers.
9. Snapshot/preset export by table domain with a secret-column tripwire test — a cheap way to make backups and
   shareable presets from a SQLite app while guaranteeing keys never leak.
10. Direction notes and progressive fields bound to the branch — a compact alternative to summaries for keeping
    durable facts in context, and a good fit for storing them on message rows.
