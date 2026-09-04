# Research: CKit ("CoomKit")

Surveyed repo: `C:\Code\chat\CKit`. Read-only survey of the feature set and data model. Framing, tone and
styling of the app are out of scope and skipped.

## 1. Overview

- A local-first SillyTavern alternative: text roleplay with character cards plus media generation through the
  user's own ComfyUI (images, video, TTS, music). Adult-content oriented; that only matters here in that every
  design decision favours local backends and user control over the prompt.
- Stack: Python 3.10 standard library only (`http.server`, `sqlite3`, `urllib`), vanilla JS/HTML/CSS frontend
  served from `web/`. No dependencies, no build step, by rule (`PHILOSOPHY.md`, `CLAUDE.md`).
- Size: ~14k lines of Python across ~24 modules (`server.py` alone is 5.7k lines and holds routes, schema and
  the single prompt-assembly path), `web/app.js` is 7.7k lines. ~40 test files in `tests/`.
- Maturity: young but dense. 22 commits, all between 2026-08-19 and 2026-08-22, versioned 0.2.0. Most features
  have measured numbers and regression tests behind them; `CLAUDE.md` (2.4k lines) is a running log of bugs
  found and design rationale. Clearly AI-assisted development at high velocity.
- Module map (`README.md` "Layout"): `server.py` routes + assembly, `engine.py` context assembly / history
  budget / swipes, `blocks.py` + `blocklib.py` prompt block model, `prompts.py` editable injected layers,
  `cards.py` card parse/export, `macros.py`, `lore.py`, `memory.py`, `regexrules.py`, `stimport.py` (ST preset
  import), `scenarios.py` + `chargen.py` (LLM-driven scenario/character generation), `llm.py` providers,
  `tools.py`, `studio.py`/`recipes.py`/`wfpack.py`/`comfy.py`/`vram.py`/`voices.py` (media generation).

## 2. Character / persona model

**Character card** (`cards.py`): parses SillyTavern chara card v1/v2/v3 from PNG (`tEXt` chunk keyed `chara` for
v2, `ccv3` for v3, base64 JSON) or plain JSON. Normalised to a flat dict of these fields (`CARD_KEYS`):
`name, description, personality, scenario, first_mes, mes_example, system_prompt, post_history_instructions,
creator_notes, tags, creator, character_version, alternate_greetings, character_book, extensions`.

- Stored as `characters.data` JSON: `{spec, name, fields{...}, raw, visual?, voice?}`. `raw` is the original
  card object kept verbatim so export round-trips; `cards.apply_edits` writes edits into both `fields` and
  `raw` so an edit survives export back to ST.
- App-specific data (appearance, pinned image seed, voice) is stored under the v3 `extensions.coomkit` key on
  export and lifted back out on import (`server._card_export`, `_card_import`). Other harnesses ignore it.
- Alternate greetings: `chats.data.greeting_index` picks `first_mes` or `alternate_greetings[i-1]` when seeding
  the first assistant message (`engine.create_chat`).
- Example dialogue (`mes_example`): parsed on `<START>` separators and `Name:` labels into alternating
  user/assistant turns (`engine.parse_examples`) and injected as fake history turns behind a system header, not
  as system text. Capped at 800 tokens and retired entirely once real history exceeds 3000 tokens
  (`EXAMPLE_CAP_TOKENS`, `EXAMPLE_RETIRE_TOKENS`). Per-chat toggle `chats.data.examples`.
- Characters also have `avatar` (file in `data/assets/`), `fav` pin, and `chats.updated`-derived "last seen".
- A chat with no character at all ("plain chat") is supported: `chats.character_id` NULL, every card-derived
  layer contributes nothing.

**User persona** (`personas` table): `name`, `avatar`, `data{description, into, refs}`. `into` is free text
about what the user likes, used as design input by the character generator. Rendered as
`[User persona: name]\ndescription` (`engine.persona_text`). A chat stores `persona_id` and it can be rebound
mid-chat (`POST /api/chats/{id}/persona`) because messages store `{{user}}` unresolved.

**Macros** (`macros.py`): `{{char}}/{{bot}}/<BOT>`, `{{user}}/<USER>`, `{{persona}}`, card fields
(`{{description}}`, `{{personality}}`, `{{scenario}}`, `{{mes_example}}`), `{{random:a,b}}`,
`{{pick:a,b}}` (stable per chat via seed), `{{roll:d20}}`, `{{time}}/{{date}}/{{weekday}}/{{isotime}}/
{{isodate}}`, `{{newline}}/{{trim}}/{{noop}}/{{// comment}}`. Case-insensitive, up to 4 passes. Unknown macros
are left alone. Resolved late: on the way to the model and on the way to the screen, never at write time.

**LLM-generated characters** (`chargen.py`): the model pitches several complete cards from the persona and a
brief, or from an uploaded picture read by a local vision model; the user revises in plain English and commits.
Output schema is the card fields plus `appearance`, `voice`, `model` (validated against real lists).

## 3. Chat features

- Streaming replies over SSE with separate `think` and `text` deltas; `<think>` blocks and
  `reasoning_content` are split out (`llm.stream`). Thinking is stored on the message (`data.think`).
- **Swipes**: alternatives live in `messages.data.swipes[]` with `data.swipe_index`; `messages.content` stays
  the canonical first take. First regenerate seeds `swipes[0]` with the original (`engine.add_swipe`). Each
  swipe carries its own `content, think, director, gen, speaker, reason`.
- **Regenerate**: last reply or any older assistant message (`swipe_message_id`); history is truncated to just
  before that message so it re-answers the same moment. A regenerate re-attaches the images stored on the user
  turn it answers.
- **Message editing**: rewrites whichever swipe is on screen (`_message_edit`). **Delete**: single message.
- **Continue / impersonate**: absent. No "continue the last reply" and no "write the user's turn" feature.
- **Branching**: absent. Swipes on older messages are the only form of alternative history.
- **Group chats** ("cast"): `chat_cast` table holds extra characters per chat with `present` flag, `ord`, and a
  staging `note`. `chats.character_id` stays the lead. One speaker per turn, chosen by six deterministic rules
  before the request (`engine.pick_speaker`: explicit pick, same speaker on re-roll, named in the text, last
  speaker keeps floor unless starved out, least-recently-spoken, lead) and the reason is stamped on the take.
  Non-speakers get a 140-char "dossier" line; a character the model has not yet seen speak in the retained
  history gets her full card once ("entrance", budgeted at 8% of context). Assistant turns are prefixed
  `Name: ` only if every retained assistant turn is attributable. Stop sequences `\nName:` for the others.
  Replies that start writing another character's line are trimmed (`engine.trim_cast_leak`).
- **Director mode**: out-of-character stage direction injected as a layer she must obey silently; optionally the
  model returns a fenced ```director block that is cut out and stored in `messages.data.director`.
- **Reply prefill** and **reasoning prefill** (per preset and live per turn). Honest labelling of when a
  remote provider only emulates it (in-band instruction) versus a local backend genuinely continuing the turn.
- **Chat metadata**: `chats.title` (user rename), `mode` (`rp` | `sms`), `memory_enabled`, and a `data` JSON
  blob holding `greeting_index, scenario, examples, aware, texting{enabled,gap_minutes,daily_cap,next_at},
  cast_leaks`. Untitled chats are labelled from scenario title, first user message, or date (`chat_label`).
- **Per-message generation stamp**: `messages.data.gen = {model, backend, preset, mode, samplers}` recorded on
  every take so an export can say what wrote each message.
- SMS side-thread per character (separate chat row, `mode='sms'`) with optional digest of the latest roleplay
  chat injected (`_rp_digest`), and a server-side daemon that lets the character text first on a schedule the
  model itself proposes (`NEXT: <minutes>` line parsed from the reply, `_chat_text_first`).
- Empty replies are not stored; a thinking model that spent the whole budget reasoning is retried with a tripled
  `max_tokens` up to a ceiling (`_chat_send`).
- Vision: up to 4 images per user turn, filenames stored in `messages.data.images`; images are only sent to
  local backends unless the remote backend is explicitly flagged `vision: true`.

## 4. Prompt construction

The prompt is an **ordered list of blocks** (`blocks.py`), stored per preset in `presets.data.blocks`. A block:
`{id, name, group, why, content, role, kind: text|marker, marker, place: order|depth, depth, enabled,
exclusive, models[], builtin, layer}`.

- `kind=text` is literal content in a role; `kind=marker` is a slot the engine fills: `card, persona, lore,
  memory, examples, history, tools, rp`.
- `place=depth` inserts N messages from the end (depth 0 = after the last message).
- `exclusive` gives real radio groups (POV first/second/third, reply length); `resolve_exclusive` keeps only the
  first enabled block per group.
- `models[]` tags a block to a model family (`blocks.family` sniffs the model id: claude/openai/gemini/gemma/
  deepseek/kimi/qwen/llama/mistral/glm/local/remote); off-family blocks are disabled automatically
  (`for_model`). This is how model-specific "anti-ism" patches ship in one library without manual toggling.
- `layer` ties a built-in block to a `prompts.py` key so its text is user-editable.
- Built-in blocks are reorderable but flagged `builtin`. `blocks.merge` appends new built-ins to stored presets
  so a saved preset does not silently lose a new feature.
- Default order (`default_blocks`): jailbreak, card, persona, lore, memory, sms rules, in-character thinking,
  POV group, director, director channel, tools, rp digest, examples, history, post_history_instructions,
  cast_absent, cast_turn. `blocklib.py` ships optional library blocks (anti-repetition, anti-slop names,
  anti-Claudisms/Geminisms/Deepseekisms, dialogue quality, interiority, length radio group, dark content,
  handshake user/assistant pair, depth-0 reminders).
- Division of labour: `server._prepare_request` decides *whether* each layer has content this turn (director bar
  open, sms mode, tools available, cast present) and passes `layers{}`; `engine.assemble_blocks` decides *where*
  it goes. An empty layer contributes nothing.
- `blocks.render` produces messages tagged with `src` provenance; `squash` merges adjacent system messages into
  one while keeping `parts[]` so the inspector can name which block produced each paragraph; provenance is
  stripped at the wire in `llm.build_payload`.
- **Injected instruction text lives in one place** (`prompts.DEFAULTS`): each layer has `label, group, desc,
  placeholders, text`. Overrides in `data/prompts.json`, editable and resettable from the UI. Includes the
  memory extractor, consolidator, scenario/character generator prompts, tool spec, headers for lore / memory /
  examples, cast layers.
- **Context budgeting** (`assemble_blocks`): `rough_tokens = len/4`. Render everything except history to get
  overhead, then `hist_budget = context - overhead - max_reply - 200 - entrance_reserve`, floor 500. History is
  kept from the newest backwards until the budget is hit. Context size comes from `presets.data.context`, else
  config `defaults.context_tokens`, else 8192. `POST /api/context/probe` asks LM Studio / `/v1/models` for the
  *loaded* context length, distinguishing it from the model's *maximum*, and caps untrusted claims.
- **Prompt inspector**: `POST /api/chats/preview` runs the same `_prepare_request` with `persist=False` and
  returns the literal payload plus per-block token costs (`blocks.cost`), so the preview cannot drift from the
  real send.
- Two request modes: `chat` (`/chat/completions`) and `completion` (raw `/completions` with client-side
  templates gemma4/chatml/llama3/plain, `llm.render_prompt`), the latter for thinking-channel control.
- Order of transforms on history: active swipe -> macros -> prompt-scope regex rules; never written back.

## 5. Memory / world info / lorebooks

**Lorebooks** (`lore.py`, tables `lorebooks`, `lore_entries`, `lore_links`):

- Two sources with different semantics, one matcher. The card's embedded `character_book` keeps legacy
  behaviour (keyless entries always fire, substring match, source order, oversized entry skipped). Imported ST
  World Info files and books "lifted" out of a card get full semantics: `constant`, `disable`, whole-word match
  (with a CJK carve-out: `\b` only when the key is ASCII-edged), `order` DESC, secondary keys with
  `selectiveLogic` AND_ANY/NOT_ALL/NOT_ANY/AND_ALL, case sensitivity, `scan_depth` (default 2 for ST books,
  20 legacy), oversized entries truncated at a sentence boundary with a visible marker.
- Entry: `{label, keys[], secondary[], logic, content, constant, enabled, case_sensitive, whole_words|NULL,
  ord, data(raw), reason}`. Refused ST features (at-depth placement, recursion, inclusion groups, probability,
  sticky/cooldown/delay, vectorized, characterFilter) are kept verbatim in `data` and reported at import.
- Import safeguards: entries keyed only on stop words are imported disabled with a reason; `probability: 0`
  entries are imported disabled; a dry-run summary reports counts, token cost and what was not honoured.
- Attachment (`lore_links`): a book is linked to a character, to one chat, or globally (both NULL). Books in play
  for a turn are the union over every present cast member, the chat, and global. Uniqueness via an expression
  index over `COALESCE(character_id,0), COALESCE(chat_id,0)`.
- Budget: one global ceiling (`defaults.lore_tokens`, default 1200) fair-shared across books (each guaranteed
  `budget // n` in a first pass, leftovers in a second). A `report` dict counts entries that matched but did not
  fit, shown in the inspector. Per-entry provenance reaches the inspector as `lore:<book>:<i>`.
- A header layer (`lore_header`) is prepended only when a stored (non-embedded) book fired.

**Memory** (`memory.py`, table `memories{chat_id, character_id, kind, content, created, updated, persona_id}`):

- Three scopes in `kind`: `user` (durable facts about the player, shared across all characters),
  `character` (relationship with one character, spans all chats with her), `chat` (scene-local). `user` and
  `character` rows are additionally bucketed by `persona_id` (NULL = shared with every persona).
- Retrieval for a turn = user ∪ character(speaker) ∪ chat(this chat), filtered to the chat's persona bucket
  plus shared (`memory.for_turn`). Ranked by scope, then word overlap with the last 6 messages, then recency
  (`rank`); capped by `max_injected` (20), `token_budget` (500) and `chat_keep` (6 newest chat-scope rows).
- Extraction: background thread after every Nth reply (`every_n_turns`, default 4) asks the model for JSON
  `{"facts":[{scope, content}]}` given existing memories and the latest exchange. Facts are sanitised:
  user-scope facts restating the persona are dropped, user-scope facts naming the character are demoted to
  character scope. Dedup happens at write time against the DB with stemmed Jaccard similarity (threshold 0.6);
  a duplicate bumps `updated` instead of inserting.
- "Remember this chat" button: reads the whole transcript (up to 6000 tokens) with a greedier prompt; in a cast
  chat, facts are filed with the single character they name (`attribute_facts`).
- Consolidation: when a scope bucket reaches `consolidate_at` (40) rows, the model merges them into fewer
  sentences; the result is rejected if it grew or dropped more than 3/4 of the rows (`consolidate`,
  `replace_scope`).
- Manual add/edit/delete via UI; `memory_enabled` per chat; `/api/memories/tidy` repairs old data.
- No embeddings or vector store anywhere; word overlap is deliberate.
- **Summarisation**: absent as a feature. History is trimmed, not summarised. The only digest is the SMS
  thread's `_rp_digest` (raw last ~900 tokens of the roleplay chat, not a summary).

**Scenario forge** (`scenarios.py`): the model pitches N distinct scenarios `{title, premise, setting, hook,
opening, tags}` from the card, persona and optionally memory; user revises conversationally; committing stores
the scenario in `chats.data.scenario`, which replaces the card's static `scenario` field in the prompt, and its
`opening` seeds the first message instead of `first_mes`.

## 6. Model and sampling settings

- **Backends**: auto-detected local servers (LM Studio 1234, llama.cpp 8080, Ollama 11434, KoboldCpp 5001,
  TabbyAPI 5000) plus hand-configured OpenAI-compatible remotes in `config.json`
  `remote_backends: [{label, url, key, vision}]`. Keys stay server-side; `POST /api/config` merges keys so a
  masked key echoed back from the browser never overwrites the stored one. Backend and model are chosen per
  request from the UI, not stored on the chat.
- **Presets** (`presets.data`): `mode (chat|completion), template (gemma4|chatml|llama3|plain), thinking,
  thinking_mode (off|normal|character), thinking_prefill, prefill, samplers{temperature, top_p, top_k, min_p,
  max_tokens, repetition_penalty, presence_penalty, frequency_penalty, seed, stop}, jailbreak_id, blocks[],
  context, note`. Seven shipped presets in `library.py`, name-keyed upsert on install so re-install refreshes
  without duplicating user edits.
- **Jailbreaks** are a separate named-row table (`jailbreaks.data{text, notes}`) referenced by preset, rendered
  as the first block.
- Live per-turn overrides from the UI: `samplers`, `thinking_mode`, `thinking_prefill`, `reply_prefill`,
  `director`, `tools`, `speaker_id`. One sampler editor only, which writes through to the active preset.
- Thinking styles: off (`chat_template_kwargs.enable_thinking=false` + `reasoning_effort: none`), normal, and
  "in-character" (a layer asks the model to reason as the character; in completion mode the thought channel is
  opened with a prefill).
- Reasoning prefill in chat mode only for Moonshot/Kimi via `partial: true` assistant message
  (`llm.wants_partial_reasoning`); remote reply prefill is emulated in-band and badged as such.
- Per-character or per-chat sampler overrides: absent. Settings are per preset plus live overrides.
- Model-family-tagged blocks (`blocks.models`) are the per-model mechanism instead.

## 7. Import/export and interoperability

- Character cards: import v1/v2/v3 PNG or JSON; export PNG (re-embedded into the avatar PNG, old chunks
  dropped) or JSON; app-specific extras under `extensions.coomkit`. Hand-made characters export as a fresh v3
  card built from `fields`.
- SillyTavern chat-completion presets (`stimport.py`): `prompts[]` + `prompt_order` -> blocks; ST marker
  identifiers mapped to slots (`charDescription/charPersonality/scenario -> card`, `personaDescription ->
  persona`, `worldInfoBefore/After -> lore`, `dialogueExamples -> examples`, `chatHistory -> history`);
  `injection_position: 1` -> depth placement; "(Choose One)" separator headers -> exclusive groups; empty
  separators and disabled blocks dropped with counts; sampler fields mapped; `openai_max_context` accepted only
  in 1024..200000; regex scripts counted and imported on a separate explicit step.
- SillyTavern World Info JSON and embedded `character_book` -> lorebooks (`lore.from_st_world`,
  `from_card_book`), with dry-run summary.
- SillyTavern regex scripts (`regexrules.from_st`): JS regex literal + `$1` replacements converted to Python;
  unsupported constructs stored disabled with the error attached; the destructive "edit stored message" mode is
  imported as view-only with a note.
- Whole-install "datapack": zip of the sqlite backup, config (keys optional), prompts overrides and assets; a
  second install can pull it over LAN (`/api/datapack`, `/api/datapack/pull`).
- Chat export: rendered PNG image of the log (browser-drawn, filed into the gallery). No JSON/JSONL chat
  export or import.

## 8. Data model

Schema in `server.py` (`SCHEMA` string, ~line 255; `MIGRATIONS` dict for added columns; `PRAGMA user_version`
re-applies `CREATE TABLE IF NOT EXISTS` on mismatch). Pattern: real columns for what is filtered or sorted on,
a `data TEXT` JSON blob for everything else.

| Table | Columns worth noting |
|---|---|
| `characters` | `name, data(JSON: spec, fields, raw, visual, voice), avatar, fav, created, updated` |
| `personas` | `name, data(JSON: description, into, refs), avatar` |
| `chats` | `character_id NULL=plain chat, persona_id, mode rp/sms, memory_enabled, title, data(JSON: greeting_index, scenario, examples, aware, texting, cast_leaks)` |
| `messages` | `chat_id, role, content (canonical first take, macros unresolved), data(JSON: think, director, swipes[], swipe_index, gen{model,backend,preset,mode,samplers}, speaker, reason, images[], unprompted, opening), created` |
| `chat_cast` | `chat_id, character_id, present, ord, since, data(note)`; unique `(chat_id, character_id)` |
| `memories` | `chat_id, character_id, kind user/character/chat, content, created, updated, persona_id` |
| `presets` | `name UNIQUE, data(JSON, see section 6)` |
| `jailbreaks` | `name UNIQUE, data{text, notes}` |
| `lorebooks` | `name, source st-world/card/hand, enabled, scan_depth NULL=default, ord, data(notes, from_card_id)` |
| `lore_entries` | `book_id, label, keys (newline-joined), secondary, logic, content, constant, enabled, whole_words NULL=inherit, case_sensitive, ord, data(raw, reason)` |
| `lore_links` | `book_id, character_id NULL, chat_id NULL`; expression unique index over COALESCE |
| `regex_rules` | `name, pattern, replace, on_prompt, on_display, min_depth, max_depth, enabled, ord, character_id NULL=global, data(trim[])` |
| `assets` | `chat_id, message_id, character_id, recipe, kind, path, data`; gallery keyed on `character_id` |
| `workflows` | ComfyUI graphs (media, not relevant) |

Config (`data/config.json`, `DEFAULT_CONFIG` ~line 160): `remote_backends[]`, `defaults{temperature, top_p,
top_k, max_tokens, context_tokens, lore_tokens}`, `memory{every_n_turns, max_injected, token_budget, chat_keep,
dupe_threshold, consolidate_at}`, `comfyui_url`, `studio`, `vram`, `allowed_hosts`. Prompt overrides in
`data/prompts.json`.

Types worth borrowing: the block record (`blocks.block`), the lore entry/book records (`lore._entry`,
`lore._book`), the memory row with scope + persona bucket, the swipe-per-take structure with `gen` stamp.

## 9. Anything else notable

- Tool calls as fenced ```tool JSON blocks in the reply rather than native function calling, because small local
  models emit them more reliably (`tools.py`); every call goes through a user approve/edit step before running.
- Image / video / TTS / music generation via ComfyUI API-format graphs with `{{prompt}}`/`{{seed}}`/`{{image}}`
  slots, optional node packs spliced out for stock installs (`wfpack.py`), and a "recipe" layer of one-click
  shots whose briefs are editable prompt layers (`recipes.py`).
- VRAM broker: unloads the chat model for a render and restores it at the same context length (`vram.py`).
- Voice cloning references with a pitch/level checker (`voiceclip.py`), per-character voice.
- Per-character gallery of generated assets, keyed on character not chat.
- Regex find/replace rules with separate prompt-side and display-side flags, depth gating, per-character
  scoping, and an HTML allowlist sanitiser for display output (`regexrules.py`).
- First-run wizard seeds presets, jailbreaks, a default persona and a starter character when tables are empty.
- Prompt inspector shows per-block token cost and lore entries that matched but did not fit.
- Local-only vision policy with an explicit per-backend opt-out flag.
- Four CSS-variable themes, mobile SMS layout under 700px, LAN sync between installs.
- Backend "load fixer" hook: a 4xx/5xx body matching "failed to load model" triggers one VRAM-freeing retry.

## 10. Verdict: ideas most worth borrowing, ranked

1. **Prompt as an ordered block list with marker slots** (`blocks.py`). One data structure for system prompt,
   card, persona, lore, memory, examples, history and post-history, with `order` or `depth` placement, roles,
   toggles, exclusive groups and model-family tags. It maps well onto thousandfaces' frozen-per-conversation
   settings: freeze the block list into the conversation row.
2. **Single assembly path shared by send and preview, with per-block provenance and token cost.** Builds the
   inspector for free and prevents drift. thousandfaces has a `Generator`; a `persist=false` mode plus `src`
   tags on messages gets most of the way.
3. **Swipes stored on the message as `data.swipes[]` + `swipe_index`, each take stamped with
   `gen{model, samplers, ...}`.** Cheap to add to the existing `message` table and covers regenerate without a
   branching model. Regenerating an older message by truncating context is the same code path.
4. **Three-scope memory (user / character / chat) with write-time dedup, Nth-turn extraction, ranked and capped
   injection, and consolidation.** The lifecycle numbers (extract every 4 turns, cap 20 rows / 500 tokens,
   consolidate at 40) are measured, and the whole thing is stdlib string matching, no embeddings.
5. **Late macro resolution**: store `{{user}}`/`{{char}}` in messages and expand on read and on send, so
   switching persona re-resolves the history. Decide this before the first character feature lands; retrofitting
   is painful.
6. **Lorebook design with one matcher and per-source adapters**, fair-shared token budget across books, links to
   character / chat / global, and an import dry run that lists what is refused. The entry schema
   (`lore_entries`) is a good direct copy.
7. **Card v2/v3 PNG round-trip with app extras under `extensions.<app>`** and the raw card kept verbatim so edits
   survive export. ~120 lines in `cards.py`; the PNG chunk code is trivially portable to TypeScript.
8. **Example dialogue as fake turns with a cap and retirement threshold**, plus a header that says they are
   demonstrations. Measurably stronger than system text per their notes and simple to implement.
9. **Every injected instruction in one editable catalogue** (`prompts.py`: label, description, placeholders,
   default, override). Matches the model-profile idea in thousandfaces and makes hidden steering visible.
10. **Model-family tagging of prompt blocks** (`blocks.for_model`) so provider-specific patches switch on and off
    with the connection rather than needing separate presets.

Not worth borrowing for thousandfaces: the cast/speaker-routing machinery (large, tightly coupled to their
group-chat design), the ComfyUI/VRAM/voice studio, the SMS daemon, and the regex-rule HTML allowlist.
