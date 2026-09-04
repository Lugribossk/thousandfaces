# Research: focus (C:\Code\chat\focus)

Survey of an existing LLM character chat app for feature and data-model ideas. Paths below are relative to the
focus repo root. UI framing, tone and styling are deliberately skipped.

## 1. Overview

- Self-described "lean SillyTavern alternative" for roleplay chat with character cards. Single-user, local web app.
- Stack: Python 3.11+ / FastAPI (async) / aiosqlite, Jinja2 server-rendered partials, HTMX 2 + Alpine 3, Tailwind v4.
  Uses the `openai` SDK for OpenAI-compatible providers and `google-genai` for Gemini. `tiktoken` for token estimates,
  Pillow for image compression.
- Size: ~9.1k lines Python in `focus/`, ~5.9k lines hand-written JS in `static/js/`, ~7.9k lines of tests
  (`tests/`, pytest with 80% coverage gate, plus Node-run frontend tests).
- Maturity: 322 commits between 2026-07-18 and 2026-08-30, one author. Schema is created with `CREATE TABLE IF NOT
  EXISTS` plus ad hoc `ALTER TABLE` column checks in `focus/core/database.py` (no migration framework). Feature set is
  narrow by design; the README states it only implements what the author uses.
- Architecture notes in `AGENTS.md` are the best entry point.

## 2. Character / persona model

Character storage (`focus/core/database.py`, table `characters`): `id, name, image_path, card_json, created_at,
is_deleted, theme_id, is_favorite, group_name`. The whole card is kept verbatim as JSON in `card_json`; only `name`
is duplicated as a column. Unknown card fields and `extensions` are preserved untouched so re-export is lossless.

Card fields the app actually reads (`focus/core/card_parser.py:normalise_card`): `name, description, personality,
scenario, mes_example, first_mes, alternate_greetings`, plus `nickname` (V3, used for `{{char}}` if set). V2/V3
fields `creator_notes, system_prompt, post_history_instructions, tags, creator, character_version, character_book,
group_only_greetings, assets, source, creation_date, modification_date` are parsed and stored but not used in prompts.

Import (`focus/core/card_parser.py`): PNG with `tEXt`/`iTXt` chunks keyed `ccv3` (preferred), `chara` or `Chara`
(V1/V2), base64 JSON with raw-JSON fallback; plain `.json` also accepted. Chunks are scanned with `struct`, no image
decoding. `validate_card_warnings` returns non-fatal spec warnings (unknown spec, wrong `spec_version`, wrong field
types) that are shown to the user after import (`focus/db/characters.py:import_character`). The uploaded PNG is kept
as the avatar. Characters created in-app are written as `chara_card_v2` JSON (`focus/db/characters.py:create_character`).
There is no PNG export of a single character; export is only via the app archive (section 7).

Greetings: `first_mes` + `alternate_greetings` are flattened into one editable list in the UI
(`focus/core/utils.py:greetings_from_card`, `focus/routers/characters.py:update_character`); index 0 is written back
as `first_mes`. On chat creation every greeting becomes a variant of one assistant message at `position 0`
(`focus/db/chats.py:create_greeting_messages`), so choosing a greeting is just swiping that message.

Character blocks (`char_blocks`: `id, character_id, name, content, role, enabled, position`): free-form extra prompt
blocks owned by the character (role system/user/assistant), toggled individually, and inserted wherever the preset
puts its `char_blocks` sentinel. This is the app's replacement for `system_prompt`/`post_history_instructions`.

Images on entities (`block_images`: `id, block_id, block_source, image_path, mime_type, position`): images can be
attached to a character, a persona, a character block or a preset block. `block_id` is overloaded to also hold
character and persona ids. Images are sent as multimodal parts with the block text, optionally placed with a
`{{media:N}}` marker (`focus/prompt_chain.py:build_content`).

Personas (`personas`: `id, name, description, avatar_path, created_at, is_deleted, is_favorite, group_name`): the
user's side. Only name + description are used in prompts (`{{user}}`, `{{persona}}`). The oldest persona is the
fallback when a chat has none (`focus/routers/stream_utils.py:get_prompt_context`).

Example dialogues: `mes_example` is exposed as a macro only; there is no parsing of `<START>` blocks and no dedicated
prompt slot. Group chats: absent. Soft delete with trash/restore exists for characters, personas and chats.

## 3. Chat features

Message model (`messages` + `message_variants`, `focus/core/database.py`): a message row is a slot with `role,
position, active_index`; content lives in variants (`variant_index, content, model_name, variant_meta, segments_json`).
Everything that changes content creates a variant:

- Regenerate / swipe: swiping right past the last variant returns `needs_generation` and the client fires a new
  generation with `regenerate=True` (`focus/db/chats.py:swipe_message`, `focus/routers/stream.py`). Variants of the
  greeting message wrap around instead.
- Edit: creates a new variant and makes it active; old ones stay swipeable. Attachments and tool calls of the previous
  variant are copied to the new one (`focus/db/chats.py:edit_message_create_variant`). Reasoning can be edited too.
- Continue: `continue_text`/`continue_reasoning` on `StreamRequest` update the current variant in place. The partial is
  appended as an assistant prefill message; providers that echo the prefill (`echoes_prefill`) resend it, otherwise the
  server synthesizes the existing text as SSE events first so the client always receives the full text
  (`focus/routers/stream.py:_run_generation_with_prefill`, `AGENTS.md` "Continue invariant").
- Branch: copies the chat and all messages up to and including a message, with all their variants, attachments and tool
  calls, into a new chat titled "Copy of ..." (`focus/db/chats.py:branch_chat`). No in-chat tree; branches are separate
  chats.
- Delete: delete one message and everything after it, or bulk delete arbitrary message ids.
- Stop: `POST /api/stop-generation/{message_id}` sets an `asyncio.Event`; the stream drains and emits `done` so the
  partial is saved as a normal variant. Client hard-aborts after 8 s if no `done` arrives.
- Partial saves during streaming: variant is upserted at most every 2 s wall clock and at tool boundaries
  (`_CHECKPOINT_INTERVAL_SECS`), so a crash or disconnect keeps the text so far. Client disconnect is handled with a
  shielded cancel scope and a fresh DB connection (`_finalize_detached`). Startup deletes assistant slots that never
  got a variant (`delete_stranded_assistant_messages`).
- Per-generation stored metadata: `model_name` on the variant, `variant_meta` JSON holding reasoning and
  provider-specific `reasoning_details`, `segments_json` describing interleaved text / reasoning / tool-call blocks.
- Usage tracking (`generation_usage`): per generation and tool iteration: prompt/completion/total/cached/reasoning
  tokens, cost and cost details from OpenRouter, provider and model.
- Chat metadata (`chats`): `title, character_id, persona_id, preset_id, tool_calls_enabled, tool_read_only, is_deleted`.
  Character, persona and preset are switchable at any time on an existing chat (nothing is frozen).
- Prompt inspector ("itemizer", `POST /api/itemize`): builds the exact message list that would be sent, without
  persisting, and returns per-message and per-part token counts (cl100k via tiktoken, area-based estimates for images,
  flat 100 for audio).
- Attachments: images and audio (`SUFFIX_MIME_MAP`), stored per variant; uploaded first, then bound to the message.

Impersonation (LLM writes the user's turn): absent. Group chats: absent. Message pinning / hiding from context: absent.

## 4. Prompt construction

Presets are ordered lists of blocks (`preset_blocks`: `id, preset_id, name, content, reasoning, role, enabled,
position, block_type, injection_depth, injection_order`). `block_type` is one of `text | chat_history |
char_description | char_personality | char_blocks | user_persona | variable` (`focus/core/models.py:BlockType`). The
non-text types are sentinels: they mark where the character description, personality, the character's own blocks, the
persona text and the chat history go. A new preset is seeded with system prompt, char description, persona, char
blocks and chat history (`focus/db/presets.py:create_preset`).

Assembly (`focus/prompt_chain.py:assemble_prompt`):

1. Enabled blocks sorted by `position`; blocks with `injection_depth` set are pulled out as "in-chat" blocks.
2. `variable` blocks are resolved first into the macro dict (see below).
3. Remaining blocks are split into pre-history and post-history by the `chat_history` sentinel and rendered to
   messages with their configured `role`. Text blocks get macros applied and images interleaved; assistant-role blocks
   may carry a `reasoning` field, which is sent as prefilled `reasoning_content` where the provider supports it.
4. In-chat blocks are inserted `injection_depth` messages from the end of history, ordered by `injection_order`
   (same semantics as SillyTavern's in-chat prompts and lorebook depth).
5. Adjacent messages with the same role are merged with `\n` (`_merge_consecutive`), except around tool calls, tool
   results, and tool-injected "internal" user messages.

Macros (`focus/core/macros.py`): `{{char}}, {{user}}, {{persona}}, {{description}}, {{personality}}, {{scenario}},
{{mes_example}}, {{time}}, {{date}}, {{weekday}}, {{time_of_day}}`, plus `{{setvar::k::v}}`/`{{getvar::k}}`,
`{{random:A,B}}`, `{{pick:A,B}}` (deterministic per chat via sha256 of chat id + body), `{{roll:N}}`, `{{reverse:x}}`,
`{{trim}}`, `{{// comment}}` (nesting-aware), `{{media:N}}`. Resolution iterates up to 10 passes so macros can
reference macros. Unknown macros are stripped with a warning. Macros are also applied to chat history content.
`MACRO_DEFINITIONS` metadata drives a macro reference modal and a test enforces it stays in sync with the values.

Preset variables: `variable` blocks named `Group:Option` form radio groups. Exactly one option per group is enabled
(enforced in `focus/db/presets.py:create_preset_block` / `update_preset_block`) and its content becomes the value of
`{{Group}}`. Shown as switches in the chat sidebar (`partials/presets/var-group.html`), so a single preset can expose
toggles such as writing style or length without editing text.

Context budgeting / truncation: absent. The whole history is always sent; the itemizer only reports the size.

Prompt caching: for Anthropic models via OpenRouter, `apply_claude_caching` (`focus/routers/stream_utils.py`) puts a
`cache_control` breakpoint on the first message and a sliding one `cache_depth` user turns back, strips any existing
breakpoints to respect the 4-breakpoint limit, and supports 5 m / 1 h TTL. The client shows a countdown of the
remaining cache TTL (`static/js/utils/claude-cache.js`). OpenRouter requests also pass `session_id = chat_id` for sticky
routing and Moonshot gets `prompt_cache_key = chat_id`.

Reasoning handling (`focus/core/tracked_fields.py`): a table of tracked delta fields (`reasoning`,
`reasoning_details`) with merge mode (append vs. index-keyed) and whether they stream to the client. Stored in
`variant_meta` and re-attached to history messages. `preserve_thinking` sampler setting: `off | tool_only | all`
controls whether prior reasoning is sent back. `filter_reasoning_details` drops provider-specific signature blobs
when the history is replayed to a different provider type. Gemini `thought_signature` is carried through the same way.

Modality filtering (`filter_unsupported_modalities`): image/audio parts are stripped when the model does not accept
them (OpenRouter model metadata `architecture.input_modalities`, cached 5 min) or when the user disables multimodal.

## 5. Memory / world info / lorebooks

Absent. `character_book` from V2/V3 cards is parsed and preserved in `card_json` but never used. No keyword
triggering, no summarisation, no vector memory. The nearest equivalents are character blocks (static, always on) and
in-chat injection depth on preset blocks.

## 6. Model and sampling settings

Providers (`providers`: `id, name, type, base_url, api_key, model, params_json`). One row = one endpoint + one model.
Types: `openai_compat, openrouter, deepseek, moonshot, google_aistudio, google_vertex`
(`focus/providers/`). Each type is a class with `stream_complete`, `fetch_models`, and capability flags
`supports_prefill, echoes_prefill, supports_tools` (`focus/providers/base.py`).

- API keys can be a literal or `SECRET:<name>` referencing the `secrets` table, so exports can omit keys and the UI
  never echoes them (`focus/core/utils.py:resolve_secret_key`, `focus/routers/providers.py`).
- Model list fetched from the provider (`/models`) and cached 5 min; OpenRouter also exposes per-model endpoints for
  choosing a specific upstream provider and quantization (`or_route`, `or_quant`, `or_no_fallbacks` in `params_json`).
- Account balance lookup for OpenRouter, DeepSeek and Moonshot (`BALANCE_CONFIG`).

Sampler settings are not on the provider row and not on the chat; they are stored in the `settings` key/value table
under `global_sampler_config_<provider_id>` and `global_custom_sampler_config_<provider_id>`
(`partials/modals/sampler.html`), i.e. one sampler profile per provider connection, sent with every request in
`StreamRequest.samplers`. Fields: `temperature, max_tokens, top_p, top_k, min_p, frequency_penalty, presence_penalty,
repetition_penalty, top_a, seed, verbosity, stream_enabled, enable_multimodal, image_format (webp/png/jpeg),
include_reasoning, reasoning_effort, thinking_budget, preserve_thinking, send_reasoning_history, cache_enabled,
cache_ttl, cache_depth`. Which ones are shown depends on provider type. A "custom body" tab adds arbitrary key/value
pairs merged into the request body (JSON-parsed when possible); `openai_compat.py` moves any non-standard key into
`extra_body`.

Per-character or per-chat sampler overrides: absent. Prompt presets (section 4) are separate from sampler settings and
are selected per chat.

## 7. Import/export and interoperability

- Character cards: import PNG (V1/V2/V3 chunks) and JSON, see section 2. No single-card export.
- SillyTavern presets: `POST /api/presets/import` (`focus/db/presets.py:import_preset`) reads ST's `prompts` +
  `prompt_order` JSON, maps the `chatHistory`, `charDescription`, `charPersonality`, `personaDescription` identifiers
  to sentinel block types, keeps `injection_position == 1` blocks as in-chat blocks with depth/order, and uses the
  largest `prompt_order` profile for order and enabled flags. Sampler values in the ST preset are ignored.
- App archive `.focus` (zip with `manifest.json`, `database.json`, asset files, `tools/*.json`;
  `focus/exchange.py`): selective export of characters, personas, presets, chats with cascading dependencies
  (chats pull in their character/persona/preset; messages, variants, attachments, tool calls, block images follow).
  Providers and secrets are opt-in. Ids, foreign keys and asset paths are rewritten to fresh values at export time
  so import is collision-free (`focus/exchange_remap.py`); import validates zip entry paths and size limits
  (`focus/exchange_sanitize.py`), runs in one transaction and removes extracted files on failure. Built-in theme ids
  are kept stable across installs.
- Backups (`focus/backup.py`): a full-archive export written to `data/backups/<timestamp>.focus`, list/restore/delete.
- Chat export to plain text/JSONL: absent.

## 8. Data model

Schema in `focus/core/database.py` (SQL) with dataclass mirrors in `focus/db/models.py` and Pydantic request models in
`focus/core/models.py`. Tables worth borrowing:

| Table | Purpose | Notable columns |
|---|---|---|
| `messages` | ordered slot per turn | `role, position, active_index` |
| `message_variants` | content alternatives per slot | `variant_index, content, model_name, variant_meta (JSON), segments_json` |
| `message_attachments` | files per variant | `chat_id, message_id, variant_id (nullable until bound), file_path, mime_type` |
| `characters` | card as opaque JSON | `card_json, image_path, is_favorite, group_name, theme_id, is_deleted` |
| `char_blocks` | extra prompt blocks per character | `name, content, role, enabled, position` |
| `personas` | user identity | `name, description, avatar_path` |
| `presets` / `preset_blocks` | prompt template as ordered blocks | `block_type, role, enabled, position (REAL), injection_depth, injection_order, reasoning` |
| `block_images` | images attached to any prompt-bearing entity | `block_id (polymorphic), block_source, position` |
| `providers` | endpoint + model | `type, base_url, api_key ('SECRET:name' indirection), model, params_json` |
| `secrets` | named API keys | `name, value` |
| `settings` | key/value | used for sampler profiles per provider, active provider, theme slots |
| `generation_usage` | per-generation token/cost log | `prompt/completion/total/cached/reasoning tokens, cost, cost_details, tool_iteration` |
| `tool_calls` | executed calls per variant | `tool_name, arguments, result, is_error, extra_message_json, result_image_path` |
| `chat_tool_states` | per-chat tool enable flags | `(chat_id, tool_name) PK, enabled` |

Details:

- `position` on blocks is `REAL` so reordering can insert between neighbours without renumbering.
- `messages.position` is a plain integer per chat; regeneration does not create new slots, it adds variants.
- `active_index` on the message plus `variant_index` on variants means the active variant is a join, not a foreign key
  (`focus/crud.py:fetch_active_variants`).
- Soft delete (`is_deleted`) on characters, personas, chats with separate hard delete endpoints and trash views.
- `segments_json` shape (`focus/core/segments.py`): list of `{"type":"text","content"}`,
  `{"type":"reasoning","html","index"}`, `{"type":"tool_boundary","tool_calls":[...]}`; used both for rendering and
  for rebuilding the exact assistant / tool / assistant message sequence when the history is sent back
  (`focus/routers/stream_utils.py:_append_segmented_tool_history`).

## 9. Anything else notable

- Tool calling (`focus/tools/`, `TOOLS.md`): built-in `read_file, list_dir, read_image, execute_shell`; external tools
  are JSON configs describing a subprocess command with JSON-on-stdin / JSON-on-stdout contract, optional image return.
  Tools have a `writes` flag for a read-only mode and a per-chat enable list. Up to `MAX_TOOL_ITERATIONS` rounds per
  generation.
- Streaming protocol: uniform SSE envelopes `start | token | meta | tool_calls | tool_result | done | error`; the
  same reducer (`_handle_event`) backs both streaming and non-streaming responses.
- Image pipeline (`focus/core/media.py`): originals kept on disk, converted on read to webp/png/jpeg with a size cap
  (3.5 MB base64, 2048 px longest edge) and a disk cache under `assets/compressed/`, invalidated by mtime.
- Themes: `themes` table with built-in and custom palettes; a character can pin a theme; dark/light slots follow the OS.
- Text expander: any small input can be edited in a large modal textarea.
- Message pruning: off-screen messages are replaced with placeholders in the DOM for long chats.
- TTS, image generation, extensions/plugins, chat backgrounds, vector memory: absent.

## 10. Verdict

Ranked by expected value for thousandfaces.

1. Message slot + variants model (`messages` / `message_variants`, section 8). Gives regenerate, swipe, edit-with-
   history, continue-in-place and greeting selection from one primitive, and is a small change to a message table.
2. Prompt preset as ordered blocks with sentinel types and in-chat injection depth (`preset_blocks`,
   `focus/prompt_chain.py`). Separates "how the prompt is shaped" from "who the character is" and maps directly onto
   the existing model-profile idea; also the natural place to hang a future lorebook injection.
3. Store the character card as opaque JSON plus a few indexed columns, and import via PNG chunk parsing
   (`focus/core/card_parser.py`, ~280 lines, no image decoding). Lossless round-tripping of V2/V3 cards for almost no
   schema cost.
4. Greetings as variants of message 0 (`focus/db/chats.py:create_greeting_messages`). Avoids a separate greeting
   picker and reuses the swipe UI.
5. Prompt inspector with per-part token counts (`POST /api/itemize`). Cheap to build once assembly is a pure function
   and very useful while iterating on prompts.
6. Preset variables as radio groups (`variable` block type, `Group:Option` naming). A lightweight way to expose
   switches like length or style on a conversation without editing the system prompt.
7. `generation_usage` table with cached and reasoning token counts and cost per generation. thousandfaces already
   receives usage from pi-ai; persisting it per message is a small addition.
8. Wall-clock checkpointing of partial replies and a graceful stop that still emits `done`
   (`focus/routers/stream.py`). Directly applicable to streaming into the `message` table.
9. Tracked-fields abstraction for reasoning and `preserve_thinking` modes (`focus/core/tracked_fields.py`), including
   dropping provider-specific reasoning signatures when the history is replayed to another provider.
10. Branch-as-copy (`focus/db/chats.py:branch_chat`). Simplest possible branching; a good stopgap before a real tree.

Deliberately not recommended: per-provider sampler profiles in a key/value table (thousandfaces' per-conversation
frozen settings are cleaner), polymorphic `block_images.block_id`, and the `ALTER TABLE`-on-startup migration style.
