# SillyTavern research notes

Survey of `C:\Code\chat\SillyTavern` (release branch, `package.json` version 1.18.0) for features and data model ideas
applicable to thousandfaces. File paths are relative to the SillyTavern repo. UI, theming, backends and the extension
inventory are deliberately skipped beyond one line each.

## 1. Overview

- Browser SPA (jQuery, no framework) served by an Express backend in the same Node process. `public/` is the client,
  `src/endpoints/` the REST API. Storage is plain files per user under `data/<user>/`: characters as PNGs with
  embedded JSON, chats as JSONL, world info as JSON, presets as JSON, settings as one `settings.json`.
- Size: `public/script.js` alone is ~10,900 lines; `openai.js` 300 KB, `world-info.js` 265 KB, `slash-commands.js`
  300 KB, `power-user.js` 176 KB. Mature (years of development, AGPL, active), with many legacy paths kept for backward
  compatibility (v1 card fields mirrored next to v2 `data`, `user_name: 'unused'` chat header, deprecated enum values).
- Two prompt pipelines: text completion (instruct/context templates, `power-user.js`, `instruct-mode.js`) and chat
  completion (prompt manager in `openai.js` + `PromptManager.js`). Only the chat completion one is relevant to
  thousandfaces.

## 2. Character / persona model

Character card (`public/scripts/char-data.js` typedefs, written by `src/endpoints/characters.js` `charaFormatData`):

- v1 top-level fields, still written for compatibility: `name, description, personality, scenario, first_mes,
  mes_example, creatorcomment, avatar, chat, talkativeness, fav, tags, create_date`.
- v2 (`spec: 'chara_card_v2'`, `spec_version: '2.0'`, everything under `data`): `name, description, personality,
  scenario, first_mes, mes_example, creator_notes, system_prompt, post_history_instructions, alternate_greetings[],
  tags[], creator, character_version, character_book, extensions`.
- `data.extensions` used by ST: `talkativeness` (0..1, group activation), `fav`, `world` (name of a lorebook file),
  `depth_prompt {prompt, depth (default 4), role ('system'|'user'|'assistant')}` (a per-character "author's note"
  injected at depth in the history), `regex_scripts[]`. Foreign keys from other tools are preserved (`chub`, `risuai`,
  `pygmalion_id`, `source_url`, `sd_character_prompt`), because `charaFormatData` starts from the raw `json_data` and
  only overwrites known keys.
- v3: `src/character-card-parser.js` reads a `ccv3` tEXt chunk with precedence over `chara`, and when writing emits both
  chunks (the v3 one is the same v2 payload with `spec: 'chara_card_v3'`, `spec_version: '3.0'`). No v3-only fields
  (`assets`, `nickname`, `group_only_greetings`, `creator_notes_multilingual`) are read anywhere in `public/`.
- Storage: one PNG per character, JSON base64 in a `chara` tEXt chunk; the avatar file name is the character's
  identity everywhere (`avatar` field, `characterFilter.names`, persona connections, chats folder name).
- Import (`src/endpoints/characters.js` `/import`): `png`, `json` (v1, v2, also Agnai/Risu/TavernAI-JSON variants),
  `yaml`, `charx` (zip with `card.json` + assets, RisuAI), `byaf` (Backyard AI archive, converts its chats too). Export:
  `png` or `json`. Embedded `character_book` is converted to a world info file on demand
  (`world-info.js` `convertCharacterBook`) and back on export (`convertWorldInfoToCharacterBook`).
- Character-level prompt overrides: `system_prompt` replaces the main prompt and `post_history_instructions` the
  "jailbreak" slot if `power_user.prefer_character_prompt/jailbreak` is on; `{{original}}` inside them splices the
  preset text back in (`macros/definitions/env-macros.js`).
- Greetings: `first_mes` plus `alternate_greetings[]`; the first message of a new chat is a message with
  `swipes = [first_mes, ...alternate_greetings]`, so choosing a greeting is just swiping. Macros in the greeting are
  re-resolved on swipe until the chat is `tainted` (`script.js` ~6873).
- Example dialogues: `mes_example` is a string with `<START>` block separators (`script.js` `parseMesExamples`), each
  block parsed into individual `{{user}}:` / `{{char}}:` lines (`openai.js` `setOpenAIMessageExamples`).
- Personas (`public/scripts/personas.js`): keyed by user avatar file name in `power_user.personas` (name) and
  `power_user.persona_descriptions[avatarId] = { description, position, depth, role, lorebook, title, connections[] }`.
  `position` is `persona_description_positions` (IN_PROMPT, TOP_AN, BOTTOM_AN, AT_DEPTH, NONE). `connections` are
  `{type: 'character'|'group', id}` links so a persona auto-selects for a character; `default_persona`; per-chat lock
  via `chat_metadata.persona`. A character can be converted to a persona (`convertCharacterToPersona`).
- Scenario / example / system prompt can be overridden per chat via `chat_metadata.scenario`, `mes_example`,
  `system_prompt` (`script.js` ~3356-3392, `group-chats.js` 561).

## 3. Chat features

- Message object (`public/global.d.ts` `ChatMessage`): `name, mes, title, gen_started, gen_finished, send_date,
  is_user, is_system, force_avatar, original_avatar, swipes[], swipe_info[], swipe_id, extra`. `extra` holds `api,
  model, type ('narrator' etc.), gen_id, bias, memory, display_text, reasoning, reasoning_duration,
  reasoning_signature, tool_invocations[], token_count, time_to_first_token, swipeable, files[], media[],
  media_display, media_index, branches[]`, plus a symbol flag to exclude a message from the prompt.
- Swipes: alternatives live on the message as `swipes[]` with `swipe_id` pointing at the active one and
  `swipe_info[i] = {send_date, gen_started, gen_finished, extra}` keeping per-swipe metadata (`script.js`
  `saveReply`, ~6583-6750). Swiping right past the end generates a new alternative. User messages can also have
  swipes. `power_user.auto_swipe` re-rolls automatically when the reply is too short or contains blacklisted words.
- Regenerate: `Generate('regenerate')` deletes the last assistant message and generates anew; swipe keeps old ones.
- Continue: `Generate('continue')` appends to the last message; chat completion either re-sends the partial message
  followed by a `continue_nudge_prompt` system message, or (with `continue_prefill`) sends it as the trailing
  assistant message (`openai.js` `populateChatHistory` ~896-918, `populateChatCompletion` ~1311-1322).
- Impersonate: `Generate('impersonate')` writes the user's next message from the persona using
  `impersonation_prompt`; the result lands in the input box, not the chat.
- Quiet generation: `Generate('quiet', { quiet_prompt })` runs a side prompt with full context but without adding to
  the chat; used by summarize, image prompt generation, slash commands.
- Editing, deleting (single, range via `/cut`, delete mode), hiding (`is_system` toggled by `/hide`, keeps the message
  but drops it from the prompt), moving, `/sendas` as another name, narrator messages (`extra.type === 'narrator'`
  sent as role system).
- Branching (`public/scripts/bookmarks.js`): `createBranch(mesId, swipeId)` copies `chat.slice(0, mesId+1)` into a
  new chat file named `<parent> - Branch #n`, sets `chat_metadata.main_chat` to the parent's name, and pushes the new
  name into `chat[mesId].extra.branches`. Checkpoints are the same with a user-chosen name plus a link rendered on the
  message. There is no tree structure; branches are independent files linked by name.
- Chat metadata (`chat_metadata`, first JSONL line): `tainted` (set once any generation or user message happened,
  gates greeting re-rendering), `integrity` (optimistic concurrency slug checked on save), `main_chat`, `persona`,
  `scenario`, `mes_example`, `system_prompt`, `world_info` (chat-bound lorebook name), `timedWorldInfo
  {sticky, cooldown}`, `note_prompt/note_interval/note_depth/note_position/note_role` (author's note),
  `variables` (chat-scoped script variables), `attachments` (data bank), `lastInContextMessageId`, `chat_id_hash`,
  `quickReply`, `script_injects`.
- Group chats (`public/scripts/group-chats.js`, `Group` in `global.d.ts`): `{id, name, members[] (avatar file names),
  disabled_members[], chat_id, chats[], activation_strategy, generation_mode, generation_mode_join_prefix/suffix,
  auto_mode_delay, allow_self_responses, avatar_url, fav}`. Each reply is generated by one member at a time.
  `activation_strategy`: NATURAL (name mentioned in input, else roll against each member's `talkativeness`, else one
  random), LIST (fixed order), MANUAL (only when triggered), POOLED. `generation_mode`: SWAP (only the speaking
  character's card is in the prompt) or APPEND / APPEND_DISABLED (all member cards concatenated with a per-field
  prefix/suffix template using `<FIELDNAME>`). Auto mode keeps generating on a timer. A solo chat can be converted to
  a group (`bookmarks.js` `convertSoloToGroupChat`).
- Message timestamps and generation timer: `gen_started`/`gen_finished`, `extra.token_count`,
  `extra.time_to_first_token` shown per message.

## 4. Prompt construction (chat completion path)

Entry point `openai.js` `prepareOpenAIMessages` -> `preparePromptsForChatCompletion` -> `populateChatCompletion`.

- The preset holds an ordered list of prompt slots (`PromptManager.js` `chatCompletionDefaultPrompts` and
  `promptManagerDefaultPromptOrder`). Each slot is `{identifier, name, role, content, system_prompt, marker,
  enabled, injection_position (RELATIVE|ABSOLUTE), injection_depth, injection_order, injection_trigger[],
  forbid_overrides}`. Marker slots have no content and are filled at runtime: `worldInfoBefore, charDescription,
  charPersonality, scenario, personaDescription, worldInfoAfter, dialogueExamples, chatHistory`. Text slots are
  `main`, `nsfw` ("auxiliary"), `jailbreak` ("post-history instructions"), `enhanceDefinitions` and any number of
  user-added ones. `prompt_order` is stored per `character_id` with a dummy id 100001 used as the global order.
- Default order: main, worldInfoBefore, personaDescription, charDescription, charPersonality, scenario,
  enhanceDefinitions (off), nsfw, worldInfoAfter, dialogueExamples, chatHistory, jailbreak.
- RELATIVE slots become one message each in list order. ABSOLUTE slots are injected into the chat history at
  `injection_depth` messages from the end, grouped by depth, then by `injection_order` (high to low), then by role
  system/user/assistant, and merged with extension prompts registered at that depth (`populationInjectionPrompts`,
  ~801-866). Author's note, summary, persona (AT_DEPTH), character depth prompt and world info `atDepth` entries all
  go through the same `setExtensionPrompt(key, value, position, depth, scan, role)` mechanism (`script.js` 8866).
- Extension prompt positions (`extension_prompt_types`): IN_PROMPT (after main/character block), BEFORE_PROMPT,
  IN_CHAT (at depth), NONE. Summary, author's note, vector memory and data bank are mapped to named slots
  (`summary`, `authorsNote`, `vectorsMemory`, `vectorsDataBank`) and inserted before or after `main`
  (`preparePromptsForChatCompletion` ~1379-1426).
- Budgeting (`ChatCompletion` class ~3822): `tokenBudget = max_context - max_response_tokens`. Fixed slots are added
  first and throw `TokenBudgetExceededError` if they do not fit. Then budget is reserved for the new-chat marker,
  group nudge, continue nudge, control prompts (impersonate/quiet) and tool definitions; chat history is filled
  newest-first until `canAfford` fails; dialogue examples are added block by block after history (or before it when
  `power_user.pin_examples`). Messages are counted with a per-model tokenizer (`tokenizers.js`), cached by hash.
- Formatting knobs in the preset: `wi_format` (`{0}`), `scenario_format`, `personality_format`, `new_chat_prompt`
  (`[Start a new Chat]`), `new_example_chat_prompt`, `continue_nudge_prompt`, `group_nudge_prompt`,
  `impersonation_prompt`, `send_if_empty`, `names_behavior` (NONE / DEFAULT = prefix `Name: ` only in groups /
  CONTENT = always prefix / COMPLETION = use the API `name` field), `squash_system_messages`, `assistant_prefill`,
  `continue_prefill`, `continue_postfix`.
- Macros (`public/scripts/macros.js` `evaluateMacros`, new engine in `macros/`): `{{user}}, {{char}}, {{group}},
  {{charIfNotGroup}}, {{persona}}, {{description}}, {{personality}}, {{scenario}}, {{mesExamples}}, {{charPrompt}},
  {{charInstruction}}, {{charDepthPrompt}}, {{charVersion}}, {{model}}, {{original}}, {{lastMessage}},
  {{lastUserMessage}}, {{lastCharMessage}}, {{lastMessageId}}, {{currentSwipeId}}, {{time}}, {{date}}, {{weekday}},
  {{isotime}}, {{isodate}}, {{datetimeformat X}}, {{idle_duration}}, {{time_UTC+n}}, {{timeDiff::a::b}},
  {{random::a::b}}, {{pick::a::b}} (stable per chat/message), {{roll:1d6}}, {{newline}}, {{trim}}, {{noop}},
  {{input}}, {{maxPrompt}}, {{summary}}, {{authorsNote}}, {{outlet::name}}, `{{// comment}}`, variable macros
  (`setvar/getvar/addvar/incvar/...` chat- and global-scoped), `{{if}}/{{else}}`. Legacy `<USER>`, `<BOT>`.
- Text completion path (not relevant here but for reference): Handlebars-like `story_string`
  (`power-user.js` 90) assembles system/description/personality/scenario/persona, then instruct sequences wrap each
  turn; `chat_start` and `example_separator` strings.

## 5. Memory / world info / lorebooks

### World info files

A lorebook is `{ entries: { [uid]: Entry }, originalData? }` stored as `data/<user>/worlds/<name>.json`. Sources for a
generation (`world-info.js` `getSortedEntries` 4478): global selection (`world_info.globalSelect`), the character's
`data.extensions.world` plus extra books linked in settings (`world_info.charLore[]`), the chat-bound book
(`chat_metadata.world_info`), the persona's `lorebook`. Duplicated books are de-duplicated by name. Insertion
strategy (`world_info_character_strategy`): evenly (sort all by `order`), character_first, global_first; chat lore then
persona lore always go first.

### Entry fields (`newWorldInfoEntryDefinition`, `world-info.js` 4002)

| field | default | meaning |
|---|---|---|
| `uid` | int | id within the book |
| `key[]` | `[]` | primary keywords; a key of the form `/regex/flags` is treated as a regex |
| `keysecondary[]` | `[]` | secondary keywords, combined with `selectiveLogic` |
| `selectiveLogic` | AND_ANY | AND_ANY (any secondary), NOT_ALL (not all secondary present), NOT_ANY (none present), AND_ALL |
| `selective` | true | legacy flag, always true now |
| `comment` | `''` | title/memo |
| `content` | `''` | text inserted; may start with decorator lines `@@activate` / `@@dont_activate` |
| `constant` | false | always active (no key scan) |
| `vectorized` | false | only activated by the vector extension, not by keywords |
| `disable` | false | off |
| `order` | 100 | insertion order; higher = closer to the chat / later in the block |
| `position` | 0 | `before` (0, before char defs), `after` (1), `ANTop` (2), `ANBottom` (3), `atDepth` (4), `EMTop` (5), `EMBottom` (6), `outlet` (7) |
| `depth` | 4 | depth for `atDepth` |
| `role` | 0 | system/user/assistant for `atDepth` |
| `outletName` | `''` | name for `{{outlet::name}}` placement |
| `probability` / `useProbability` | 100 / true | percent chance to activate once matched |
| `ignoreBudget` | false | not counted against the token budget |
| `excludeRecursion` | false | cannot be activated by other entries' content |
| `preventRecursion` | false | its content does not trigger others |
| `delayUntilRecursion` | 0 | only checked in recursion passes; number = level |
| `scanDepth` | null | per-entry override of how many messages to scan |
| `caseSensitive`, `matchWholeWords` | null | per-entry overrides of globals |
| `group` | `''` | comma-separated inclusion groups: only one entry per group activates |
| `groupOverride` | false | this entry wins its group outright |
| `groupWeight` | 100 | weight for the random group pick |
| `useGroupScoring` | null | pick group winner by number of matched keys instead |
| `sticky` | null | stays active for N messages after activation |
| `cooldown` | null | cannot re-activate for N messages after (sticky) activation ends |
| `delay` | null | inactive until the chat has at least N messages |
| `matchPersonaDescription`, `matchCharacterDescription`, `matchCharacterPersonality`, `matchCharacterDepthPrompt`, `matchScenario`, `matchCreatorNotes` | false | also scan those texts for keys |
| `characterFilter {names[], tags[], isExclude}` | | only for / not for these characters |
| `triggers[]` | `[]` | restrict to generation types (normal, continue, impersonate, swipe, regenerate, quiet) |
| `automationId` | `''` | fires a Quick Reply with the same id |
| `addMemo`, `displayIndex` | | editor-only |

Global settings (`getWorldInfoSettings` 795): `world_info_depth` (2 messages scanned), `world_info_budget` (25 % of
context), `world_info_budget_cap` (absolute tokens, 0 = none), `world_info_recursive`, `world_info_max_recursion_steps`,
`world_info_min_activations` and `..._depth_max` (keep scanning deeper until N entries are active),
`world_info_include_names` (prefix `Name:` in scanned text), `world_info_case_sensitive`, `world_info_match_whole_words`,
`world_info_use_group_scoring`, `world_info_overflow_alert`.

### Scan algorithm (`checkWorldInfo`, `world-info.js` 4597-5163)

1. Build a buffer from the last `world_info_depth` messages (newest first, `WorldInfoBuffer`), plus any extension
   prompts flagged `scan` (author's note, summary), plus the optional character/persona texts per entry.
   `budget = round(world_info_budget% * maxContext)` capped by `world_info_budget_cap`.
2. Load timed effects from `chat_metadata.timedWorldInfo.{sticky,cooldown}[world.uid] = {hash, start, end,
   protected}`; an effect whose `end <= chat.length` is dropped (and an ended sticky starts its cooldown); one whose
   `start >= chat.length` and not protected is dropped (chat did not advance, e.g. swipe). `delay` is computed from
   `chat.length < entry.delay`.
3. Loop while `scanState != NONE` (states INITIAL, RECURSION, MIN_ACTIVATIONS). For each not-yet-activated entry, skip
   if disabled, wrong trigger type, character filter, on delay, on cooldown (unless sticky), `delayUntilRecursion`
   outside a recursion pass, `excludeRecursion` inside one. Activate immediately if `@@activate`, externally forced
   (`/wi-activate`), `constant`, or sticky. Otherwise require a primary key match (substring, or whole-word with
   `(?:^|\W)key(?:$|\W)`, or regex), then the secondary key logic.
4. Sort the newly activated set (sticky first, then by book order), resolve inclusion groups
   (`filterByInclusionGroups`): sticky members win, then `groupOverride` by order, else group scoring (most matched
   keys) if enabled, else weighted random by `groupWeight`; a group that already has an active entry blocks the rest.
5. Roll `probability` for each (sticky entries skip the roll; failures are remembered so they are not re-rolled).
   Accumulate content, substitute macros, stop adding once tokens exceed the budget (entries with `ignoreBudget`
   still go in).
6. If recursion is on and new entries were activated, add their content to the recursion buffer and loop with
   state RECURSION; if `min_activations` is unmet, increase scan depth by one and loop (MIN_ACTIVATIONS); if there are
   pending `delayUntilRecursion` levels, run another RECURSION pass per level. `world_info_max_recursion_steps` caps
   loops.
7. Build output: entries sorted by `order` and bucketed by `position` into `worldInfoBefore`, `worldInfoAfter`,
   example-message top/bottom, author's-note top/bottom, `atDepth` grouped by `(depth, role)`, and outlets.
   Content is passed through the regex extension with placement WORLD_INFO. Record new sticky/cooldown effects.

Import converters exist for Agnai memory books, Risu lorebooks, NovelAI lorebooks and the card `character_book`
format (`convertCharacterBook` 5498, which maps `keys/secondary_keys/insertion_order/enabled/position` and the
ST-specific `extensions.*` snake_case fields listed in `src/endpoints/characters.js` `convertWorldInfoToCharacterBook`).

### Summarize (`public/scripts/extensions/memory/index.js`)

- Settings: `source` (extras | main LLM | in-browser WebLLM), `prompt` (default asks for a summary of "the most
  important facts and events", `{{words}}` budget), `template` (`[Summary: {{summary}}]`), `position/role/depth/scan`
  like any extension prompt, `promptWords` (200), `promptInterval` (every 10 messages), `promptForceWords` (summarize
  when N words accumulated), `overrideResponseLength`, `maxMessagesPerRequest`, `prompt_builder` (DEFAULT = quiet
  prompt with full context including the previous summary; RAW = a fresh prompt containing only the previous summary
  plus messages since it), `memoryFrozen` (pause), `SkipWIAN`.
- The summary is stored on the message it was generated at (`chat[idx].extra.memory`), so the latest summary is
  found by scanning backwards; deleting or regenerating messages naturally rolls back (`getLatestMemoryFromChat`
  357, `setMemoryContext` 964). Previous summary is folded into the next ("use that as a base and expand").
- Exposed as `{{summary}}` macro and `/summarize` command.

### Vector storage (`public/scripts/extensions/vectors/index.js`)

- Embeddings via local transformers.js or provider APIs; server-side store in `src/endpoints/vectors.js` (vectra).
- Chat memory: every message is chunked (`message_chunk_size` 400) and embedded by hash; on generation the last
  `query` (2) messages form the query, `insert` (3) top hits above `score_threshold` (0.25) that are older than the
  last `protect` (5) messages are removed from the history and re-inserted as one block via `template`
  (`Past events:\n{{text}}`) at `position/depth` (`rearrangeChat` 776). Optional per-message summarization before
  embedding (`summarize`, `summary_prompt`).
- Files / Data Bank: attached documents are chunked (`chunk_size` 5000, `overlap_percent`) and the top
  `chunk_count` chunks are injected as `Related information:\n{{text}}`.
- World info: entries with `vectorized` (or all with `enabled_for_all`) are embedded per book and the top
  `max_entries` (5) are force-activated in the next scan via `WorldInfoBuffer.externalActivations`
  (`activateWorldInfo` 1623).

### Author's note (`public/scripts/authors-note.js`)

Per-chat text in `chat_metadata.note_*` with `interval` (insert every N user messages), `depth`, `position`, `role`;
a per-character default note (`extension_settings.note.chara[]` with `useChara` and `position` replace/before/after)
and a global default. World info entries at ANTop/ANBottom wrap around it.

## 6. Model and sampling settings

- Chat completion settings (`openai.js` `default_settings` 403): `temp_openai, freq_pen_openai, pres_pen_openai,
  top_p_openai, top_k_openai, min_p_openai, top_a_openai, repetition_penalty_openai, seed, n, stream_openai,
  openai_max_context, openai_max_tokens, reasoning_effort, verbosity, show_thoughts, function_calling,
  tool_call_recurse_limit, media_inlining, inline_image_quality, enable_web_search, request_images,
  squash_system_messages, assistant_prefill, assistant_impersonation, use_sysprompt (Claude system param),
  names_behavior, continue_prefill, continue_postfix, custom_prompt_post_processing, bias_presets (logit bias),
  chat_completion_source` plus a `<source>_model` field per provider and provider-specific extras (OpenRouter
  provider/quantization lists, custom URL with include/exclude body and headers, Azure deployment, Vertex auth).
- A preset (`default/content/presets/openai/Default.json`) is one JSON with all of the above, the prompt slot list
  (`prompts`) and `prompt_order`. So sampling, prompt template and provider selection are one unit. Presets are
  stored per API type (`src/endpoints/presets.js`), selected by name; `bind_preset_to_connection` re-selects the last
  preset per source when the source changes.
- Connection Profiles extension (`extensions/connection-manager/index.js`): a named bundle of `api, preset, model,
  proxy, instruct, context, sysprompt, tokenizer, stop-strings, start-reply-with, reasoning-template, api-url,
  secret-id, regex-preset` applied via slash commands; can be bound to a character.
- Per-character overrides: only `system_prompt`/`post_history_instructions` in the card and `prompt_order` per
  `character_id` in the preset. No per-character or per-chat sampling parameters; the preset is global mutable state.
  Chat-level: `/model`, `/preset` commands change globals; nothing is frozen into the chat (unlike thousandfaces).
- Message-level provenance is recorded instead: `extra.api`, `extra.model` per swipe, used to decide whether reasoning
  signatures can be replayed to the same model (`setOpenAIMessages` 614-621).
- Max context: preset value, with `max_context_unlocked` to exceed the UI slider caps; `context_size_derived` reads
  it from the backend for local models.
- Reasoning (`reasoning.js`, `power_user.reasoning`): reasoning templates with prefix/suffix (`<think>`), auto-parse
  from output, optional `add_to_prompts` (replay up to `max_additions` previous reasoning blocks), display duration.

## 7. Import/export and interoperability

- Character card PNG: tEXt chunk `chara` (base64 JSON, v2) and `ccv3` (same, v3 header). Read prefers `ccv3`
  (`src/character-card-parser.js`). Field list in section 2. Import also accepts `json`, `yaml`, `charx`, `byaf`.
- Chat JSONL (`src/endpoints/chats.js`, `public/global.d.ts` `ChatFile`): line 0 is the header
  `{ chat_metadata, user_name: 'unused', character_name: 'unused' }`, following lines are `ChatMessage` objects
  (`name, is_user, is_system, send_date, mes, extra, swipes, swipe_id, swipe_info, gen_started, gen_finished, title,
  force_avatar, original_avatar`). Chat files live at `chats/<character avatar name>/<chat name>.jsonl`; group chats
  at `group chats/<id>.jsonl`. Import converts Ooba (`data_visible` pairs), Agnai, CAI Tools, KoboldLite, Risu, and
  Chub flat JSON. Export as `jsonl` or plain text.
- World info JSON: `{ entries: { uid: {...fields above} } }`; character book on the card uses the spec shape
  `{ name, entries: [{ id, keys, secondary_keys, comment, content, constant, selective, insertion_order, enabled,
  position: 'before_char'|'after_char', use_regex, extensions: {...snake_case ST fields} }] }`.
- Presets: full settings JSON per API (section 6). Prompt manager prompts can also be exported alone.
- Group: `src/endpoints/groups.js` writes `groups/<id>.json` with the `Group` fields.
- Settings: one `settings.json` per user containing `power_user`, `world_info`, `extension_settings`, api settings.

## 8. Data model worth borrowing (with references)

- `ChatMessage` + `SwipeInfo` (`public/global.d.ts` 66-88): alternatives as an array on the message with an active
  index and per-alternative metadata, instead of separate message rows. Simple and keeps history linear.
- `extra.api` / `extra.model` per message and per swipe (`script.js` `saveReply`): provenance that makes mixed-model
  conversations and reasoning replay rules possible.
- `extra.memory` on a message (`extensions/memory/index.js` 964): summary anchored to the point in history it covers,
  so truncation/deletion invalidates it for free.
- `extra.branches[]` + `chat_metadata.main_chat` (`bookmarks.js` 186-243): file-copy branching with back-links,
  no tree tables.
- World info entry (`world-info.js` 4002) and the card `character_book` mapping (`src/endpoints/characters.js`
  663-722): the interchange subset is `keys, secondary_keys, selectiveLogic, content, comment, constant, enabled,
  insertion_order, position, depth, role, probability, scan_depth, case_sensitive, match_whole_words, group,
  group_weight, group_override, sticky, cooldown, delay, exclude_recursion, prevent_recursion,
  delay_until_recursion, vectorized`.
- `chat_metadata.timedWorldInfo` (`world-info.js` 479-793): timed effects as `{hash, start, end, protected}` keyed by
  `world.uid`, expressed in message indices rather than time.
- Prompt slot (`PromptManager.js` `Prompt` 80-196): `{identifier, role, content, marker, enabled, injection_position,
  injection_depth, injection_order, injection_trigger[]}`; an ordered list of these is the whole prompt template.
- `setExtensionPrompt(key, value, position, depth, scan, role)` (`script.js` 8866) as the single registry through
  which author's note, summary, persona, character depth prompt and lorebook depth entries reach the prompt.
- Persona descriptor (`personas.js` 515-530): `{description, position, depth, role, lorebook, title, connections[]}`.
- v2 card `data` object (`char-data.js` 51-67) as the canonical character shape.

## 9. Other notable features (one line each)

- Tool calling (`public/scripts/tool-calling.js`): registry of `{name, displayName, description, parameters, action,
  formatMessage, shouldRegister, stealth}`; invocations stored in `extra.tool_invocations` and replayed; recursion
  limit `tool_call_recurse_limit`.
- Slash commands / STscript (`slash-commands.js`, `slash-commands/`): a full scripting language with variables,
  closures, pipes; nearly every UI action has a command.
- Quick Replies extension: user-defined buttons that run STscript; per-character and per-chat sets;
  `automationId` on lorebook entries can trigger them.
- Regex extension (`extensions/regex/engine.js`): find/replace scripts applied to user input, AI output, world info,
  reasoning, or display only, with min/max depth; stored globally, per character card (`regex_scripts`) or preset.
- Image generation (Stable Diffusion / ComfyUI / cloud), captioning, TTS (many providers), translation, character
  expressions (sprites by classified emotion), gallery, assets downloader, token counter, chat backups, Data Bank
  (file attachments with scrapers), Connection Profiles, WebLLM in-browser models.
- Logit bias presets, CFG scale (negative prompts) per chat, logprobs viewer, itemized prompt viewer
  (`itemized-prompts.js`, shows token cost per prompt section).
- Tags and folders for characters, favorites, bulk edit, character search across chats (`/api/chats/search`),
  recent chats, statistics.
- Instruct/context/system-prompt/reasoning templates for text completion, auto-selected by model name regex or chat
  template hash.
- Multi-user with per-user data directories and optional login.

## 10. Verdict

Ranked ideas for thousandfaces:

1. Swipes as `swipes[]` + `swipe_id` + `swipe_info[]` on the message row. Cheapest way to get alternatives and
   regenerate history; the greeting picker falls out of it for free.
2. Character card v2 import/export from PNG (`chara` chunk) and JSON, storing `data` as-is and mapping only the
   fields used. This is the one format every card site and app produces.
3. A minimal lorebook: `keys, secondary_keys, logic, content, constant, order, position (before/after/depth),
   probability, scan_depth, enabled`, scanned over the last N messages with a token budget. Recursion, groups and
   timed effects can be layered on later without schema changes if the entry is a JSON blob or has nullable columns.
4. Prompt template as an ordered list of slots with marker slots for character/persona/lorebook/history, stored in
   the model profile and frozen into the conversation (fits the existing freeze design better than ST's global
   mutable preset).
5. Depth injections: one mechanism (`position, depth, role`) reused by author's note, persona, summary and lorebook
   entries instead of special cases.
6. Per-message provenance (`api`, `model`, gen timing, token count) since the app already streams from several
   connections.
7. Summaries anchored to a message (`extra.memory`) with an interval trigger and "fold previous summary in" prompt.
8. Personas with `{description, position/depth/role}` and a default persona; per-conversation persona lock.
9. Branching by copying the prefix into a new conversation with a `parent`/`branch_of_message` reference and a list
   of child names on the message.
10. Character-level `system_prompt` / `post_history_instructions` overrides with `{{original}}` splicing.

What the smaller clones typically drop, which suggests where the complexity is not worth it: world info recursion,
min-activations, inclusion groups, group scoring, sticky/cooldown/delay, outlets and decorators (they keep keys,
secondary keys, constant, order, position, probability); the text-completion instruct/context template system; group
chats beyond simple round-robin; STscript, Quick Replies and the extension framework; the v1 field mirroring; multi
user; CFG, logit bias, logprobs; the multi-source vector storage (they either do none or a single chat-memory
retrieval); per-character prompt order.
