# Research: ChungusHub

Surveyed from `C:\Code\chat\ChungusHub` (read-only). Paths below are relative to that repo. The repo ships an unusually thorough `architecture/*.md` set; most claims here come from those docs cross-checked against the type files and the SQLite baseline migration.

## 1. Overview

- Self-hosted, local-first LLM roleplay frontend. SillyTavern-compatible formats (cards, world info, chats, regex scripts, personas) without sharing ST code.
- Stack: Bun server (`server/index.ts`, single process, SQLite via `bun:sqlite`, REST + one WebSocket) serving a SvelteKit 5 SPA (`src/`). Tailwind v4. Runtime deps are tiny: `gpt-tokenizer`, `marked`, `dompurify`, `svelte-dnd-action`. Portable build via `bun build --compile`.
- Size: 548 `.ts`/`.svelte` files, ~146k lines, 86 test files (1518 tests at time of docs). 115 commits over ~2.5 weeks (2026-08-19 to 2026-09-04), so a squashed/curated history of a mature codebase rather than a young one. Version 1.0.0, public releases for Win/macOS/Linux.
- Architecture conventions worth noting: every subsystem splits into a pure, injectable core (`utils/`, `types/`, `memory/engine.ts`, `lorebook/engine.ts`) plus a thin reactive wrapper, so the same code prices the prompt in the UI meters and builds it for the send. A `contracts.test.ts` file asserts hand-kept cross-boundary couplings.

## 2. Character / persona model

Both live in one table, `character_library` (`type` = `character` | `persona`, `data_json`). Split into two halves (`src/lib/types/library.ts`):

- `identity` (never versioned): `name`, `imageUrl`, `tags[]`, `gallery[]`, `sprites[] {path,label}`, `defaultSprite`, `portraitFocus` (focal point + zoom, so one portrait renders in several aspect ratios without cropped bytes).
- `data` (versioned): `traits`, `traitLabels`, `hiddenTraits`, `traitCategories`, `alternateGreetings[]`, `lorebookIds[]`.
- `CharacterTraits`: `description`, `personality`, `scenario`, `exampleDialogue`, `firstMessage`, `systemPrompt`, `postHistoryInstructions`, `characterVersion`, `creator`, `creatorNotes`, plus a ChungusHub-only `background`. Personas use only `description`.
- `PERMANENT_TRAITS` is a registry: each field carries its label, its per-field macro (`{{description}}`, `{{mesExamples}}`, `{{charPrompt}}` …), whether it joins the whole-sheet `{{character}}` blob, and whether it seeds the chat. The editor derives its "Not sent to AI" badges from whether the active preset references the field's macro.
- **Character versions** (`character_versions` table): named peer variants ("pirate", "calmer take"), not history. Entry `data` always mirrors the active variant. First fork materialises an "Original" baseline. Chats pin a version (`chats.character_version_id`) and every request from that chat resolves the pinned row; version deletion is refused while chats pin it.
- **New Chat Defaults** on the entry (siblings of `data`, never exported): `defaultPersonaId`, `defaultConnectionId`, `defaultPresetId`, `defaultVersionId`. Seeds only: stamped at chat birth, no effect afterwards.
- Personas: a name, portrait, one description, linked lorebooks. App-wide "active persona" (`activePersonaId` setting) is the fallback; a chat can claim its own. Library enforces a floor of one persona.
- Greetings: `firstMessage` + `alternateGreetings` are seeded as **root-level sibling messages** of a new chat (swipeable), stored raw with `{{char}}`/`{{user}}` unexpanded so a persona change reflows them. `chats.seeded_greetings` records what the card handed over; while a chat's rows are exactly that list, a card edit rewrites them in place (`refreshSeededGreetings`).
- Example dialogue: SillyTavern `<START>` blocks, re-headed with the preset's `exampleSeparator`; trimmed oldest-first under context pressure.
- Import: PNG `chara` tEXt/iTXt chunk or JSON, V1/V2/V3 (V3 `ccv3`-only chunk not read). Own fidelity block embedded at `data.extensions.chungushub`. Bulk ST profile-folder import with a ledger (`import_sources`) so re-runs bring only what is new.
- Sprites: per-character labelled image set; a "Sprites" engine asks the model which label fits the newest reply (JSON answer, label stored on `messages.sprite_label`).

## 3. Chat features

- **Tree, not list** (`architecture/chat-sessions.md`): `messages.parent_id` + `sibling_index`; chat holds `root_message_id`, `active_leaf_id`, `canon_leaf_id`. Multiple roots allowed (greetings). Swipe, regenerate, edit-as-branch and fork are all "new sibling + move leaf". Nothing is ever overwritten by regeneration unless the user picks `replace`, and even then the old row is deleted only after the new one lands.
- Edit: `save_only` (in place) or `create_branch` (new sibling). No "edit and truncate below". A `minor` edit flag advances `minor_edited_at` instead of `edited_at` so memory summaries are not invalidated by typo fixes.
- Delete: `this_only` (children re-parent) or `with_descendants`; DB repairs chat pointers inside the delete transaction (`repairChatPointers`). Confirm dialogs state real counts; a press-and-hold scales with blast radius.
- Regenerate: `replace` | `branch`, both roles (a user turn can get a fresh reply beside the old one).
- Continue: extends the newest assistant turn in place; reply appended with restatement trimming (`utils/continuation.ts`), preset-owned `continuePrompt` as trailing user message.
- Impersonate: writes the user's turn from a draft; history roles are swapped so the model sits in the user seat (`utils/composer-transforms.ts`). Perspective (first/second/third) stored per chat.
- Spellcheck: on-demand draft correction shown as a word diff, approve/reject.
- Opening Scene: generates a fresh root sibling from an optional direction (`{{idea}}`), through the full prompt pipeline.
- Story map: Buchheim tidy-tree canvas over the whole forest, branch labels (`messages.branch_label {name,color}`), canon path, compare two branches, search across branches.
- Chat metadata: `title`, `is_favorite`, `character_id`, `character_version_id`, `feature_state` (opaque JSON: steering reuse history, impersonate perspective, per-chat scene, claimed `connection`/`persona`/`preset`, attached and muted `lorebooks`), `seeded_greetings`, `messages_rev` (delta sync).
- Per-message metadata: `persona_id` (locked at send), `thinking`, `attachments_json`, `model`, `provider`, `tokens_prompt/completion`, `finish_reason`, `generation_ms`, `first_token_ms`, `reasoning_ms`, `lore_json` (lorebook trace), `sprite_label`, `rev`.
- Generation survives socket loss: server owns the stream (`LiveGeneration` map), commits the turn itself (`commitGeneratedTurn`), a returning page re-attaches with `llm-attach`. One committing generation per chat.
- Composer extras: per-chat drafts (synced), input history recall, `/commands` (`commands/registry.ts`: `/retry`, `/swipe`, `/continue`, `/branch`, `/steer`, `/opening`, `/go N`, `/duplicate`), find-in-chat across branches, duplicate chat (optionally with memory), ST `.jsonl` chat import (swipes become siblings). No group chat (roadmap).

## 4. Prompt construction

- **Presets** (`src/lib/types/database.ts` `PromptPreset`): an ordered list of `PromptItem {role, content, enabled, note}`; the whole prompt is authored as items, with macros. Stored as JSON files under `user-data/presets/`, draft-over-committed editing, PNG "preset card" export (`chungus_preset` chunk).
- **Macros** (`src/lib/macros.ts`): pure `{{name}}` → string map, single pass, unknown names stay literal. SillyTavern names where ST has one (`{{char}}`, `{{user}}`, `{{description}}`, `{{mesExamples}}`, `{{persona}}`, `{{lastMessage}}` …) plus own ones: `{{character}}` (whole sheet), `{{lorebook}}`, `{{memory}}`, `{{chatHistory}}` (structural: injects native-role turns), `{{chatHistoryLastN}}` (parameterised excerpt). Deliberately no `{{if}}`, no arguments, no variables, no randomness, so meter and send always agree.
- **Preset controls** (`PromptControl`): author-defined widgets (text, textarea, toggle, slider, range, select, radio, tags) each bound to a macro name, so `{{pov}}` in an item resolves to the reader's choice via `injectedText`. Sections, "bundles" (named value kits), meta (author/version/description/writtenFor/cover). See `defaults/presets/standard_chungus.json` for a complete example: narrator/story-bible/direction/memory/history/style items with ~10 controls.
- Assembly (`utils/prompt-assembly.ts`): resolve enabled items → messages with token attribution in four buckets (preset / context / memory / chat). **Context budget trim**: budget = connection `contextSize` − response − margin, converted into tokenizer-estimate space via per-model calibration; first drop example-dialogue blocks oldest-first, then drop oldest `{{chatHistory}}` turns; `overBudget` flag surfaced on the composer chip. Memory-archived turn ids are excluded from history only when `{{memory}}` is actually placed. Steering notes and at-depth lorebook entries splice into the history at a depth (author's-note model). Finally `applyPostProcessing` reshapes for strict APIs (`none | merge | semi-strict | strict | single-user`, per connection).
- `pruneEmptyBlocks`: opt-in removal of `<tag>…</tag>` wrappers whose macros all resolved empty.
- **Regex rules** (`utils/regex-rules.ts`): find/replace over user/assistant text, scoped to display, prompt, or both, never the stored rows; optional depth bounds (`minDepth`/`maxDepth`); a preset can carry its own rules. ST regex scripts import.
- **Prompt hold**: optional per-gate (send/regenerate/continue/spellcheck/impersonate) review dialog where the assembled messages can be edited before the wire.
- Tokenizer: two local BPE encodings (o200k/cl100k) plus a per-model EMA calibration factor learned from provider-reported `prompt_tokens` (`src/lib/tokenizer/`).
- Prompt debug log: every request/response persisted server-side (`prompt_log`, capped 500) with messages, tools, params, tuning, routing; panel with compare view.

## 5. Memory / world info / lorebooks

**Lorebooks** (`src/lib/lorebook/`, `architecture/lorebook.md`): standalone `lorebooks` rows; characters, personas and chats link by id; a book can be `global`. Entry fields use ST World Info names verbatim (`key`, `keysecondary`, `selectiveLogic`, `constant`, `disable`, `order`, `probability`, `caseSensitive`, `matchWholeWords`, `scanDepth`, `triggers`, `sticky`, `cooldown`, `delay`, `group`/`groupOverride`/`groupWeight`/`useGroupScoring`, `position`/`depth`/`role`, three recursion flags); unmodelled fields ride in `entry.rest` / `book.extensions` for lossless round trip. Own additions: per-key match rules (anywhere / whole word / word start / regex, per-key case), `scanFields` (scan card description/personality/scenario/persona/creator notes too). Activation knobs cascade entry → book → global with `null` = inherit. Engine (`engine.ts`) is pure with injectable RNG: constant + keyword (AND/NOT logic), trigger %, recursion with levels and cross-book option, sticky/cooldown/delay measured off earlier turns' stored traces (branch-correct for free), inclusion groups (one winner per label), token budget as `budgetPercent` of the prompt budget. Every scan produces a `LorebookTrace` stored on the assistant turn (`messages.lore_json`) with a status per entry (`keyword`, `constant`, `sticky`, `noMatch`, `rolledOut`, `cooldown`, `groupLost`, `trimmed` …); a "Test scan" box runs the same engine over typed text.

**Chat memory** (`src/lib/memory/`, `architecture/memory.md`): hierarchical episodic summaries only, no fact tier (the doc argues at length why facts were rejected). `memory_episodes {layer, content, source_message_ids, anchor_message_id}`; layer 0 = one summary per `batchSize` turns; when a layer exceeds `maxPerLayer`, the oldest `promoteCount` adjacent episodes are LLM-merged one layer up; top layer compacts in place. **The archive boundary is not stored**: `resolveCoverage` tiles the active path with episode coverage on every read, so branching and swiping cost no writes and walking back restores the deep answer. Episodes are active / dormant (another branch, inside verbatim tail) / dead (covered turn deleted or edited after the episode, reaped). `verbatimTail` (default 16) is always live. Recall enters only via `{{memory}}`; archived turns are dropped from `{{chatHistory}}`. Per-chat enable + auto/manual + config overrides copied from app defaults at enable time; memory runs on its own routed connection. No vector memory.

**Steering** (`steering_notes`, `src/lib/types/steering.ts`): guidance notes with `scope` = `global | character | version | chat`, `enabled`, `mode` = `once | pinned`, `depth`/`role` overrides (null = inherit). Grouped by role+depth and spliced into history. A `once` note is deleted in the same transaction as the turn it rode.

## 6. Model and sampling settings

- **Connection** (`src/lib/types/llm.ts`): `{id, name, provider, model, contextSize, postProcessing, promptPlaceholder, routing (OpenRouter), samplingParams (BYO allow-list), reasoningDialect, generation: GenerationSettings}`. Secrets in `connection_credentials` keyed by connection id, never on the client object.
- `GenerationSettings`: temperature, maxTokens, topP, topK, minP, topA, repetitionPenalty, frequencyPenalty, presencePenalty, seed, serviceTier, streamResponses, reasoningEffort, showReasoning, parseReasoning, verbosity, sendImages, imageDetail, promptCaching, cacheTtl.
- `SAMPLING_SLIDERS` (`src/lib/config/sampling.ts`) is the single knob list with `supportedKey`, `apiField`, `neutral` value; a knob is omitted from the request when at neutral. **"visible === sent"**: each provider profile declares a `paramPolicy` (`reported` per-model via `supported_parameters`, `base-only`, static allow-list, or `declared` = the BYO connection owner ticks what the endpoint accepts), and the UI hides what will not be sent.
- 14 provider profiles as data files (`server/llm/providers/*`); two implementations (OpenAI-compatible generic, Anthropic native). Inline reasoning-marker extraction (`<think>`, Harmony, Magistral). BYO base URL probing (`/v1` vs root).
- **Routing**: one flat map, every calling point (`primary`, `assistant`, each engine) → a connection id. Engines never override their connection's sampling.
- Per-chat overrides: a chat can claim its own `connection`, `persona`, `preset`, version pin, and attach/mute lorebooks (`ChatFeatureState`, resolved as `chatValue ?? appValue` in `utils/chat-setup.ts`). No per-message sampling override. Steering/prompt control values belong to the preset, not the chat.
- Legacy `ChatSettings {model, systemPrompt, temperature, maxTokens}` on `settings_json` still exists but is superseded by the claim mechanism.

## 7. Import/export and interoperability

- Characters: import PNG/JSON (ST V1/V2/V3), export ST V2 card as `.json` or `.png` with own block under `data.extensions.chungushub`; bulk export as zip with sprites (ST layout `<Name>/<label>.png`) and gallery.
- Lorebooks: import native World Info and `character_book` (both shapes, detected structurally); export native World Info with own overrides in `extensions`. Book identity fingerprint dedupes the same book arriving in many cards.
- Chats: import ST `.jsonl` (swipes → siblings, `is_system` kept, timings recovered); no chat export.
- Personas and backgrounds: from ST profile folder (`settings.json` + `User Avatars/`).
- Regex: ST scripts import; export own envelope only.
- Presets: own JSON + PNG card; ST presets deliberately refused with a named error.
- Whole-app: folder snapshots with hardlinks, scheduled + pre-upgrade + pre-restore, restore at boot via journal (`architecture/backups.md`).

## 8. Data model worth borrowing

Baseline migration is in `server/db.ts` (`CREATE TABLE` block around line 227). Tables: `chats`, `messages`, `settings` (key/value JSON blobs, synced), `character_library`, `character_versions`, `lorebooks`, `steering_notes`, `memory_state`, `memory_episodes`, `assistant_*`, `chat_drafts`, `input_history`, `connection_credentials`, `prompt_log`, `import_sources`, `message_tombstones`.

Patterns:
- Message tree columns: `parent_id`, `sibling_index`, plus `root_message_id`/`active_leaf_id`/`canon_leaf_id` on the chat, repaired in every delete transaction.
- Identity vs data split on library entries, so portraits/tags stay while variants swap.
- Opaque JSON `feature_state` column on chats the server never parses; client normaliser degrades corruption to defaults. Lets features add keys without migrations.
- Traces stored on the turn (`lore_json`, timings, sprite label), never in per-chat counters, because a swipe is its own generation.
- `edited_at` vs `minor_edited_at` as two different staleness signals.
- `messages_rev` + tombstones for delta transcript sync.
- Steering `scope`/`scope_id` as real columns with no FK (scope names different tables).
- Types: `PromptPreset`/`PromptItem`/`PromptControl` (`src/lib/types/database.ts`), `LorebookEntry`/`Lorebook` (`src/lib/lorebook/types.ts`), `Episode`/`MemoryConfig` (`src/lib/memory/types.ts`, `config.ts`), `Connection`/`GenerationSettings` (`src/lib/types/llm.ts`), `SteeringNote` (`src/lib/types/steering.ts`), `ChatFeatureState` (`src/lib/types/chat.ts`).

## 9. Anything else notable

- Chungus Assistant: in-app tool-calling agent (35 tools generated from an entity registry) that edits cards, lorebooks, messages, memory summaries; approval ladder read < write < delete; skills as on-demand documents.
- Backgrounds + ambient effects, per-chat scene override.
- Stats screen: one streamed SQL pass over all messages, effort vs story counts, heatmap, shareable poster cards.
- Prompt review/hold dialog before send.
- Cross-device sync over one WebSocket with coarse scope hints; multi-device LAN access with allowlist + password.
- Roadmap only: TTS, image generation, group chat, extensions, visual novel mode. No tools/function calling for the story itself.

## 10. Verdict: ideas most worth borrowing, ranked

1. **Message tree with `parent_id` + `sibling_index` + `active_leaf_id`** — swipes, regenerate, edit-as-branch and fork all become one operation, and nothing is lost; it is the foundation every other feature here sits on.
2. **Preset as an ordered list of macro-bearing items with author-defined controls bound to macros** — turns the frozen system prompt into an editable document while letting non-authors tune it via widgets; the default preset shows how far this goes.
3. **Character = identity + versioned data, with per-field macro registry (`PERMANENT_TRAITS`)** — one table for characters and personas, ST-compatible fields, and the editor can tell which fields the current prompt actually sends.
4. **Derived (not stored) memory boundary over episodic summaries** — branch-safe long-chat memory with no cursor to corrupt; the doc's reasoning against a "facts" tier is worth reading before designing memory.
5. **Lorebooks as standalone rows with ST field names verbatim and a per-turn scan trace** — keyword world info that imports/exports losslessly, and every reply can explain which entries fired and why others did not.
6. **`chatValue ?? appValue` claims on an opaque per-chat JSON column** — lets a chat override connection/persona/preset/lorebooks without schema changes or a settings-resolution layer; maps directly onto thousandfaces' frozen-conversation model as the next step.
7. **Steering notes scoped global/character/version/chat with `once`/`pinned` and depth placement** — author's-note functionality that stacks, with the one-shot spent in the same transaction as the turn.
8. **"visible === sent" sampling: one slider table with `apiField` + `neutral`, provider profiles declaring a param policy** — the UI can never show a knob the request drops; neutral values are omitted.
9. **Server-owned generation that outlives the socket and commits the turn itself** — a mobile/background tab losing the stream does not lose the reply; relevant if thousandfaces ever streams from a process the UI can detach from.
10. **Tokenizer calibration (per-model EMA from provider `prompt_tokens`) feeding a real context-budget trim** — cheap local counting made honest, with examples dropped before history and an `overBudget` flag surfaced in the UI.
