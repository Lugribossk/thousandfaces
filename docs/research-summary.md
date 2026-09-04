# Research summary: five LLM character chat apps

Consolidates `research-ckit.md`, `research-focus.md`, `research-orb.md`, `research-chungushub.md` and
`research-sillytavern.md`. SillyTavern (ST) is the reference implementation the other four clone or react against.
thousandfaces today: conversations with streamed assistant messages, connections, model profiles whose defaults are
frozen into the conversation row at start, image support. No characters, lorebooks, branching or memory.

## 1. Comparison table

| Feature area | CKit | focus | Orb | ChungusHub | SillyTavern |
|---|---|---|---|---|---|
| Character model | Card JSON `fields` + verbatim `raw`, own data in `extensions.coomkit` | Card as opaque `card_json`, only `name` as column; extra `char_blocks` | CCv2 fields as columns, V3 extras in `extensions.orb.v3` | `identity` + versioned `data`; per-field macro registry; named versions pinned by chat | PNG per character, v1 fields mirrored beside v2 `data` |
| Personas | Table; rebindable mid-chat | Table; oldest is fallback; switchable | Table; pin chain conversation > character > default, auto-pin on first send | Same table as characters (`type`); app-wide active + per-chat claim; `persona_id` on each message | Keyed by avatar file; `{description, position, depth, role, lorebook, connections[]}`; per-chat lock |
| Greetings | `greeting_index` picks at chat creation | All greetings = variants of message 0 | Root sibling messages; macros re-roll until first user msg | Root sibling messages, raw macros; rewritten if card edited | Message 0 `swipes[]`; re-resolved until `tainted` |
| Swipes/alternatives | `data.swipes[]` + `swipe_index` on row, per-take `gen` stamp | Slot + `message_variants` table, `active_index` | Tree siblings | Tree siblings (`sibling_index`) | `swipes[]` + `swipe_id` + `swipe_info[]` on message |
| Branching | None (swipe older msg truncates) | Copy prefix into new chat | `parent_id` + `active_leaf_id` | `parent_id` + root/active/canon leaf; story map | Copy prefix into new file, `main_chat` back-link |
| Edit / continue / impersonate | Edit swipe; no continue, no impersonate | Edit = new variant; continue in place with prefill; no impersonate | Edit in place or fork-edit; continue; no impersonate | Edit in place or branch; continue; impersonate w/ role swap | All three; continue via nudge or prefill; impersonate to input box |
| Group chat | `chat_cast`, deterministic speaker rules, entrance budget | None | `group_members`, manual/round-robin/director, 3 context modes | None (roadmap) | `Group` file; NATURAL/LIST/MANUAL/POOLED; SWAP/APPEND cards |
| Prompt template | Ordered blocks, `text|marker`, order/depth, exclusive groups, model-family tags | Ordered `preset_blocks` with sentinel types, `injection_depth` | Hardcoded headings; KV-cache-stable prefix + per-turn tail | Ordered `PromptItem[]`, structural `{{chatHistory}}` macro | Prompt manager slots, marker slots, RELATIVE/ABSOLUTE depth |
| Macros | ST names + random/pick/roll/time; late resolve, unknown left alone | ST names + setvar/getvar; 10 passes; unknown stripped | Names raw, inline (random/roll) fired at store time | Single pass, no args/if/random by design | Full engine incl. `{{if}}`, variables, `{{original}}` |
| Lorebooks | Two semantics (card legacy vs ST full), fair-share budget, links char/chat/global | None (parsed, unused) | Constant/keyword/at_depth, priority; agent-picked entries; overlay changesets | Full ST field set verbatim + own match rules; per-turn trace | Reference: recursion, groups, sticky/cooldown, budget %, vectorized |
| Summarisation/memory | 3-scope facts (user/character/chat), Nth-turn extraction, dedup, consolidate | None | Manual compress into new conversation; direction notes per branch | Hierarchical episodic summaries, derived coverage, no facts | Summary anchored on message `extra.memory`; vector chat memory |
| Sampling presets | Per preset + live overrides; writes through | One profile per provider in settings KV | `model_configs` per endpoint, with `role` writer/agent | Per connection; "visible === sent" slider table | Global preset = samplers + prompt slots + provider |
| Per-chat overrides | Persona, greeting, scenario, examples toggle, memory flag | Character, persona, preset all switchable | Freezes scenario/PHI/persona/`macro_seed`; card read live | `feature_state` JSON: `chatValue ?? appValue` claims | `chat_metadata`: persona, scenario, examples, system prompt, world |
| Card import/export | v1/v2/v3 PNG+JSON in, PNG/JSON out; ST presets, WI, regex | PNG/JSON in; no single-card export; ST presets | PNG in (+4 card sites), V3+V2 PNG out with `orb_id` chunk | PNG/JSON in (no `ccv3`-only), V2 out; ST chats, WI, regex | PNG/JSON/yaml/charx/byaf in; PNG/JSON out |
| Prompt inspector | Preview = same path `persist=False`, per-block cost | Itemizer, per-part tokens | Per-turn `conversation_logs`, context-size estimate | Meters on same pure assembly; `prompt_log` 500; prompt hold | Itemized prompts viewer |
| Provenance / usage | `gen{model,backend,preset,samplers}` per take | `model_name` on variant; `generation_usage` table w/ cost | `writer_draft`, logs per turn | model/provider/tokens/timings/`lore_json` per message | `extra.api/model`, `gen_started/finished`, `token_count` |
| Other notable | ComfyUI media, SMS daemon, regex rules, tools as fenced JSON | Tool calling, Claude cache breakpoints, tracked reasoning fields | Director/Writer/Editor passes, expressions, TTS, documents | Assistant agent, steering notes, sprites, sync, backups | STscript, extensions, Quick Replies, Data Bank |

## 2. Convergent designs

Where three or more apps landed on the same mechanism.

- **Character stored as the card JSON, with only searchable fields as columns.** CKit (`fields` + `raw`), focus
  (`card_json`), ChungusHub (`data_json`), ST (the PNG itself). Orb is the exception with one column per CCv2 field
  and still needs an `extensions` blob. All four clones put app-specific data under `data.extensions.<app>` so
  other tools ignore it. See research-ckit.md s2, research-focus.md s2, research-orb.md s2.
- **Greeting choice is a swipe of the first message.** focus (variants of message 0), Orb and ChungusHub (root
  siblings), ST (`swipes[]` on message 0). Only CKit uses a separate `greeting_index`. Orb, ChungusHub and ST also
  keep greeting macros unresolved until the first user message so a persona change reflows them.
- **Prompt template = ordered list of blocks with marker slots and depth injection.** CKit blocks, focus
  `preset_blocks`, ST prompt manager; ChungusHub is the same idea expressed as items containing structural macros.
  Common shape: `{role, content, enabled, order, kind text|marker, depth?}`. Markers: character description,
  personality, scenario, persona, lorebook before/after, examples, history. Variations: CKit adds exclusive radio
  groups and model-family tags; focus adds `variable` blocks; ST adds `injection_trigger[]`. All import ST presets
  by mapping ST marker identifiers to their own marker types (research-ckit.md s7, research-focus.md s7).
- **One depth-injection mechanism reused by everything.** ST `setExtensionPrompt(position, depth, role)` serves
  author's note, summary, persona, character depth prompt and lorebook `atDepth`; focus and CKit reuse block depth;
  ChungusHub splices steering notes and lorebook entries at depth. research-sillytavern.md s4, research-chungushub.md s5.
- **Prompt inspector from the same assembly path as the real send.** CKit `persist=False`, focus itemizer,
  ChungusHub pure assembly feeding both meters and send, ST itemized prompts. Per-block/per-part token attribution
  in all four. The precondition is that assembly is a pure function of (conversation, template, character, ...).
- **Per-generation provenance on the message/take, not the chat.** All five record model (and provider/api) per
  alternative; focus, ChungusHub and ST add token counts and timings; focus adds cost. Used for mixed-model
  conversations and to decide whether stored reasoning can be replayed (ST, focus). research-focus.md s3/s8.
- **Lorebook entry uses ST World Info field names.** CKit, Orb (with alias mapping) and ChungusHub keep ST names
  (`key`/`keys`, `keysecondary`, `selectiveLogic`, `constant`, `order`, `position`, `depth`) and store unmodelled
  fields verbatim for round-trip. All three scan the last N messages with substring/whole-word/regex matching, and
  all three skipped most of ST's long tail (section 5).
- **Late `{{char}}`/`{{user}}` resolution.** CKit, ChungusHub and ST (for greetings) store names as macros and
  resolve on read and on send; Orb resolves names late but fires inline random macros at store time. focus also
  applies macros to history content. Only the name macros are agreed on; randomness is not (section 3).
- **Frozen or pinned per-conversation prompt inputs.** Orb freezes scenario, post-history instructions, persona and
  `macro_seed`; ChungusHub pins character version, persona and connection per chat; ST locks persona, scenario,
  examples, system prompt per chat. This matches thousandfaces' existing freeze design; the variation is what is
  frozen (text vs ids) and whether the character description is read live (Orb) or pinned to a version (ChungusHub).
- **Example dialogue split on `<START>`.** CKit, ChungusHub and ST parse blocks and drop them first under context
  pressure (CKit caps at 800 tokens and retires them after 3000 tokens of history; ChungusHub trims oldest-first;
  ST adds them after history fills). focus and Orb only substitute the raw string.

## 3. Divergent choices worth deciding on

### Alternatives and branching: swipes on the row vs slot+variants vs message tree

- Swipes on the row (CKit, ST): `swipes[]` JSON + active index on the message. Cheapest schema change; history
  stays a flat list. Regenerating an older message must truncate (CKit) or copy the chat (ST) because the tail
  belongs to the old take. Per-swipe metadata ends up as a parallel array (`swipe_info[]`).
- Slot + variants (focus): `messages` is the ordered slot, `message_variants` holds content. Same linearity as
  swipes but relational, so per-variant attachments, usage and reasoning are normal rows. Branching still means
  copying the chat.
- Tree (Orb, ChungusHub): `parent_id` on messages, `active_leaf_id` on the conversation. Swipe, regenerate,
  edit-as-branch, fork and greetings are all "insert sibling, move leaf". Costs: reading the transcript is a
  root-to-leaf walk (recursive CTE), deletes must repair leaf pointers, and every feature that indexes "position in
  chat" (summaries, sticky lorebook effects) has to be branch-aware. ChungusHub solves the latter by deriving
  coverage on read instead of storing cursors (research-chungushub.md s5).

Recommendation: tree. Both apps that started with a tree report every other chat feature collapsing into one
operation, and the two file-copy branchers (focus, ST) call it a stopgap. With synchronous SQLite the recursive
CTE runs inside the component render and `useDb("message")` already re-renders on writes, so there is no async
tree-loading layer to build. Store `active_leaf_id` on the conversation row; frozen settings are unaffected since
the whole tree shares one conversation. Retrofitting a tree onto a swipes array later is the change that is hard.

### Memory: facts vs episodic summaries vs compress-into-new-conversation vs none

- Facts (CKit): three scopes, Nth-turn extraction, word-overlap ranking, dedup and consolidation. Cross-chat by
  design (a character remembers the user across conversations). Many tunables; quality depends on the extractor.
- Episodic summaries (ChungusHub, ST summarize): summaries over ranges of turns, anchored to messages so deletion
  and branching invalidate them. ChungusHub's architecture doc argues facts were rejected; research-chungushub.md
  s5 points to it. Per-conversation only.
- Compress into a new conversation (Orb): manual, user edits the summary, then a new conversation starts with the
  summary plus the last N messages. No rolling state.
- None (focus): send everything, report the size.

Recommendation: start with none plus a context-size readout, then Orb's compress-into-new-conversation. It fits the
frozen model exactly (the new conversation copies the frozen settings and links to its parent) and needs no
background jobs. If rolling memory is wanted later, anchor summaries to message ids in the tree (ST/ChungusHub)
rather than adopting a facts tier, which additionally needs cross-conversation scoping and dedup.

### Where sampling settings live

ST: global mutable preset. focus: per provider. CKit: per preset plus live overrides. Orb: per model config.
ChungusHub: per connection with per-chat claims. thousandfaces already freezes them into the conversation, which
research-focus.md and research-sillytavern.md both judge cleaner than their subject's approach. Keep it; the two
additions worth taking are ChungusHub's "visible === sent" knob table with neutral values omitted from the request,
and per-message provenance so a mid-conversation connection change is recorded.

### Persona binding

Rebindable mid-chat (CKit, focus) vs pinned at first send (Orb, ChungusHub per message, ST chat lock).
Recommendation: pin the persona id into the conversation at first send (Orb's auto-pin), but keep `{{user}}`
unresolved in stored messages so a deliberate rebind still works without rewriting history.

### Macro scope

ChungusHub: single pass, no randomness, no conditionals, unknown names literal, so meter and send always agree and
the prompt prefix stays byte-stable for caching. CKit/ST/focus: random/pick/roll/time plus variables; focus strips
unknown macros, the others leave them. Orb fires random macros at write time and seeds them per conversation.
Recommendation: ChungusHub's minimal set plus `{{time}}`/`{{date}}`; leave unknown macros literal; no random or
variable macros until a use appears. Cards from the wild use `{{char}}`/`{{user}}` overwhelmingly, rarely more.

### Character `system_prompt` / `post_history_instructions`

ST replaces the main prompt only if a user setting is on; Orb replaces unless `prevent_prompt_overrides`; CKit and
focus route the card fields into marker blocks; ChungusHub exposes them as `{{charPrompt}}` macros the preset may
or may not reference. Recommendation: marker/macro approach so the frozen template decides placement and the
editor can show "not sent" for fields the template ignores (ChungusHub's `PERMANENT_TRAITS`).

### Card storage shape

Opaque JSON plus indexed columns (focus, CKit, ChungusHub) vs CCv2 columns (Orb). Recommendation: JSON. Keep the
original card verbatim, write edits into it, index `name` and tags, put own data under `extensions.thousandfaces`.
Orb's stable-id chunk (`orb_id` tEXt, fallback UUIDv5 of the PNG hash) is worth copying for idempotent re-import.

### Context budgeting

CKit, ChungusHub and ST trim history to a budget with local token estimates; focus and Orb send everything.
Recommendation: report size first (needed for the inspector anyway); add trimming when a connection exposes a
context size. ChungusHub's per-model calibration from provider-reported `prompt_tokens` is the honest version.

## 4. Interop formats to support

### Character card v2 / v3

PNG container: `tEXt` (or `iTXt`, focus) chunk keyed `chara` holding base64 JSON; v3 adds a `ccv3` chunk with the
same payload and `spec: 'chara_card_v3'`. Read `ccv3` first, then `chara`; write both. Plain `.json` also accepted
everywhere. Chunks can be read with a byte scan, no image decoding (research-focus.md s2, ~280 lines).

Envelope: `{ spec: 'chara_card_v2' | 'chara_card_v3', spec_version: '2.0' | '3.0', data: {...} }`. v1 cards are the
`data` fields at top level with no `spec`.

`data` fields (v2): `name, description, personality, scenario, first_mes, mes_example, creator_notes, system_prompt,
post_history_instructions, alternate_greetings[], tags[], creator, character_version, character_book, extensions`.

v3 additions (parsed and preserved by focus/Orb, used by none for prompting): `nickname` (focus uses it for
`{{char}}`), `group_only_greetings[], assets[], source[], creation_date, modification_date,
creator_notes_multilingual`. Park them under `extensions` or keep the raw card; do not add columns.

`extensions` keys written by ST that are worth honouring on import: `world` (lorebook name), `depth_prompt {prompt,
depth, role}` (character author's note), `talkativeness`, `fav`, `regex_scripts[]`. Foreign keys (`chub`, `risuai`,
`pygmalion_id`, `source_url`) must be preserved untouched. Own data goes under `extensions.thousandfaces`.

Prompt usage of the fields: `description`, `personality`, `scenario` into marker slots; `first_mes` +
`alternate_greetings` as root siblings; `mes_example` split on `<START>` and `{{user}}:`/`{{char}}:` lines;
`system_prompt`/`post_history_instructions` as optional slots; `creator_notes`, `tags`, `creator`,
`character_version` display only. See research-sillytavern.md s2, research-ckit.md s2.

### World Info / `character_book` minimal subset

Two shapes with the same content. ST file: `{ entries: { [uid]: Entry } }` with camelCase names. Card-embedded
`character_book`: `{ name, description?, scan_depth?, token_budget?, recursive_scanning?, extensions, entries: [ {
id, keys[], secondary_keys[], comment, content, constant, selective, insertion_order, enabled, position:
'before_char' | 'after_char', use_regex, extensions: { ...snake_case ST fields } } ] }`. ChungusHub detects the two
structurally; Orb maps aliases `key/keysecondary/comment/disable/position`.

Subset all three lorebook implementations honour, and the recommended entry model:

| Own field | ST file name | card `character_book` name |
|---|---|---|
| `keys[]` | `key` | `keys` |
| `secondary_keys[]` | `keysecondary` | `secondary_keys` |
| `selective_logic` | `selectiveLogic` (AND_ANY, NOT_ALL, NOT_ANY, AND_ALL) | `extensions.selectiveLogic` |
| `content` | `content` | `content` |
| `comment` | `comment` | `comment` |
| `constant` | `constant` | `constant` |
| `enabled` | `!disable` | `enabled` |
| `order` | `order` (higher = later, closer to chat) | `insertion_order` |
| `position` | `position` 0 before / 1 after / 4 atDepth | `before_char` / `after_char`, depth in `extensions.position` |
| `depth`, `role` | `depth`, `role` | `extensions.depth`, `extensions.role` |
| `scan_depth`, `case_sensitive`, `match_whole_words` | same, camelCase, `null` = inherit | `extensions.*` snake_case |
| `use_regex` | key of form `/re/flags` | `use_regex` |
| `raw` | everything else, verbatim | everything else, verbatim |

Keep `probability`, `group`, `sticky/cooldown/delay`, recursion flags, `vectorized`, `characterFilter`, `triggers`
in `raw` and report them as not honoured on import (CKit's dry-run summary, research-ckit.md s5). Book-level:
`name`, `enabled`, `scan_depth`, links to character / conversation / global (CKit `lore_links`). Scan the last 2
(ST default) to 6 (Orb) messages, sort by `order`, apply a token budget. Full field table in research-sillytavern.md
s5; three implementations in research-ckit.md s5, research-orb.md s5, research-chungushub.md s5.

## 5. Features every clone drops

Not worth doing early; the reference implementation has them and the four clones either omit them or implement a
fraction (ChungusHub being the outlier that implements most of World Info).

- World Info long tail: recursion, `min_activations`, inclusion groups and group scoring, sticky/cooldown/delay,
  outlets and `@@activate` decorators, `vectorized`, `characterFilter`, per-entry `triggers`, `automationId`.
- Vector memory and Data Bank: none of the four clones has embeddings; CKit chose word overlap deliberately.
- Text-completion instruct/context templates (only CKit and Orb have a raw completion transport, for local
  thinking control).
- STscript, Quick Replies, the extension framework, per-character prompt order, multi-user, v1 field mirroring.
- CFG scale, logit bias, logprobs, `n` alternatives per request.
- Impersonate (absent in CKit, focus, Orb) and group chat (absent in focus, ChungusHub; large and coupled in CKit
  and Orb). Chat export (absent in CKit, focus, ChungusHub).
- Media generation, TTS, expressions/sprites, translation: three of five have some, all out of scope here.

## 6. Ranked shortlist for thousandfaces

### Foundation (hard to change later)

1. **Message tree: `parent_id` on `message`, `active_leaf_id` on `conversation`.** One primitive for swipe,
   regenerate, edit-as-branch, fork and greetings; both tree apps say every later feature depended on it.
   research-orb.md s3/s10, research-chungushub.md s3/s8; alternatives in research-focus.md s8, research-ckit.md s3.
2. **Character as verbatim card JSON + indexed `name`/tags, own data under `extensions.thousandfaces`, PNG
   `chara`/`ccv3` import and export with a stable id chunk.** Lossless round-trip with every card site for one
   table. research-focus.md s2, research-orb.md s2, research-sillytavern.md s2/s7.
3. **Prompt template as an ordered block list with marker slots and depth placement, frozen into the
   conversation as JSON.** Replaces the single system prompt string and gives lorebook, persona, examples and
   steering a place to land without special cases. research-ckit.md s4, research-focus.md s4,
   research-sillytavern.md s4.
4. **Store `{{char}}`/`{{user}}` unresolved in messages and greetings; resolve on read and on send.** Every app
   that resolved early regretted it; decide before the first character lands. research-ckit.md s10 item 5,
   research-chungushub.md s2.
5. **Per-message provenance and usage columns: connection/model, sampling snapshot, prompt/completion/cached/
   reasoning tokens, timings.** pi-ai already returns usage; a swipe is its own generation so it lives on the
   message, not the conversation. research-focus.md s8 (`generation_usage`), research-chungushub.md s3.
6. **Persona table with the id pinned into the conversation at first send.** Fits the freeze model; combined with
   item 4 a rebind stays possible. research-orb.md s2 (pin chain), research-sillytavern.md s2.
7. **Greetings as root siblings of the tree.** Falls out of items 1 and 4; no greeting picker UI needed.
   research-focus.md s2, research-orb.md s2, research-chungushub.md s2.

### Features (incremental)

8. **Prompt inspector from a single pure assembly function with per-block token counts.** Prevents preview drift
   and is the main tool for iterating on templates. research-ckit.md s4, research-focus.md s3,
   research-chungushub.md s4.
9. **Swipe / regenerate / edit-as-branch / continue as tree operations, with delete-with-descendants and pointer
   repair in one transaction.** research-chungushub.md s3, research-orb.md s3, continue invariant in
   research-focus.md s3.
10. **Minimal lorebook per section 4 with a per-turn trace stored on the assistant message.** Keyword world info is
    the second most used card feature after the card itself; the trace explains what fired. research-orb.md s5,
    research-chungushub.md s5, research-ckit.md s5.
11. **Depth injection as one mechanism** for author's note / steering notes, persona-at-depth and lorebook
    `atDepth`, driven by the template block `depth`. research-sillytavern.md s4, research-chungushub.md s5.
12. **Example dialogue parsed into fake turns with a cap and retirement.** Measurably better than system text per
    CKit and cheap. research-ckit.md s2, research-sillytavern.md s2.
13. **Compress history into a new linked conversation** with a user-edited summary plus kept tail as the first
    memory feature. research-orb.md s3/s10.
14. **Template variables as radio groups bound to macros** (length, POV, style) so a frozen template still has
    switches. research-focus.md s4, research-chungushub.md s4, research-ckit.md s4 (exclusive groups).
15. **Streaming checkpoint every ~2 s and a stop that still finalises the message**, plus cleanup of stranded
    assistant rows at startup. research-focus.md s3, research-chungushub.md s3.
