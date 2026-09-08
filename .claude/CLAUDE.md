# Project overview

An experiment with creating an LLM chat app with Electron, React and Mui. The concept is similar to SillyTavern, the user talks/roleplays/storytells with an LLM-driven character. Also a testbed for how a larger application build with this stack could work and what patterns would be useful there.

The renderer does almost everything, including database access, so components can query synchronously. It runs with `contextIsolation` and without Node: the preload (`src/electron/preload.ts`) opens the sqlite file and exposes it through the context bridge, see `src/electron/sqliteBridge.ts`, and main (`src/main.ts`) handles what only it can do, like file dialogs (`src/electron/fileBridge.ts`). Everything the preload exposes is typed on `window` in `src/electron/bridges.ts`. The entry points are `src/main.ts`, `src/renderer.tsx` with `src/index.html`, and `src/electron/preload.ts`.


## Electron and Vite

- `npm run dev` starts the app from the sources: main runs as TypeScript through Electron's Node, the preload too, and the renderer through Vite's dev server started inside main.
- `npm run build` bundles main and preload (`src/electron/vite.main.config.ts`) and the renderer (`src/electron/vite.renderer.config.ts`) into `target/electron`, which `npm run start` runs. The built renderer is served on the `app://` scheme.
- `npm run package` builds and then wraps the build with Electron's binary via `@electron/packager` in `target/package` and zips it to `target/dist` (`src/electron/package.ts`). The zip is standalone: the database, Chromium's profile and `app.log` land in `data/` next to the exe (`target/data` in dev), and `themes/` holds the theme schema and example. Main's and the renderer's console output goes to the log file, since a packaged app on Windows has no console.
- The renderer has no Node. Anything needing it goes through the preload or main; a Node import in renderer code becomes an empty stub in Vite and fails at runtime. Use `src/data/bytes.ts` instead of Buffer.
- Main sets a strict Content Security Policy and blocks navigation. Never render untrusted text as HTML, only as React elements. Since the renderer only runs our code, main also grants its origin CORS access on responses from other hosts, because some LLM providers (OpenCode) send no CORS headers.
- Main takes `--db=<file>`, `--path=<route>` and `--headless` arguments for scripts that drive the app, see `../test/e2e/launchApp.ts`.


## Database

Sqlite via a wrapper for Kysely that makes queries synchronous. This means it can be used inside React components in a radical departure from how things are normally done. Use the `useDb(...tables)` hook when doing so which also takes care of rerendering when tables are updated.

- `Database` takes a `SqliteHandle` (`src/db/SqliteHandle.ts`): `openSqlite` for a file in the same process, `bridgedSqlite` in the renderer.
- Run `npm run generate:database-schema` after updating migrations to re-generate the schema types.
- Document tables and columns in the `comments` map in `src/db/generateDatabaseSchema.ts`, which puts them into the generated types as JSDoc. Keep migration comments to things about the DDL itself.
- This is an experiment with no users or data so just edit the initial migration instead of creating new ones for now.


## LLM interaction

LLM interaction via the @earendil-works/pi-ai library. The main target is a local LLM with e.g. Llama.cpp, but pi-ai makes other providers easy so we might as well have support for that too.

- @earendil-works/pi-ai documentation: https://raw.githubusercontent.com/earendil-works/pi/refs/heads/main/packages/ai/README.md
- Non-obvious pi-ai behaviors found so far are collected in [pi-ai-notes.md](pi-ai-notes.md). How local models behave with tool calls is measured in [tool-call-findings.md](tool-call-findings.md). Which prompting strategy gives diverse scenario pitches is measured in [scenario-creator-findings.md](scenario-creator-findings.md); the script to re-run it is `target/forge-experiment/run.ts`.
- Memories are saved by the model through the `remember` tool and appended to the system prompt of later replies when their source message is on the active branch, see `src/prompt/memories.ts`. They are viewed and edited from the conversation's menu.
- Characters can have extra images with keywords (`character_image`). When there are any, the `show_image` tool lets the model attach one to its reply (`message.shown_image_id`), see `src/prompt/characterImages.ts`.
- Lorebooks (SillyTavern's World Info) are rows in `lorebook` with their `lore_entry` rows, linked to characters through `character_lorebook`. Before each reply the enabled entries of the character's books are scanned against the newest messages and the matches go into the system prompt as the "Lore" part, see `src/prompt/lore.ts`. Cards' embedded `character_book` and standalone World Info files are read and written by `src/characters/lorebook.ts`, keeping the fields the app does not honor (position, probability, timers) in `raw`. Books are only shown per character at `/characters/:id/lore` for now.
- Users can attach an image to a message (`message.attachment_image_id`). It is sent to the model when the model takes images, which llama.cpp connections declare with the `vision` flag, and otherwise only mentioned in the text.
- `src/llm` is the machinery that sends prompts to a model and streams the answers back; `src/prompt` is what gets said: the parts of the roleplay system prompt and their queries, the prompt for a conversation (`conversationPrompt.ts`), the rewrite and continue instructions, the tools the model can call with their handlers (`tools.ts` dispatches to `remember` in `memories.ts` and `showImage` in `characterImages.ts`), and the utilities that suggest names, scenarios and characters. Those utilities take a `Completer` (`src/prompt/Completer.ts`), which the `Llm` satisfies, so `src/prompt` never imports `src/llm` beyond the token estimators and JSON parsing.
- One-off completions for utilities (naming a conversation, suggesting scenarios and characters) go through `Llm.complete()`, which streams so progress can be shown. The tolerant JSON parsing for their answers is in `src/llm/jsonAnswer.ts`.
- Replies are generated by the shared `Llm` (`src/llm/Llm.ts`), which streams into the `message` table so the UI just reads rows via `useDb`. Connections to LLM providers are rows in the `connection` table, see `src/llm/connections.ts`. `connection.provider` is a plain string: the hosted pi-ai providers with a model catalog behind an API key are registered in `hostedProviders` there, so adding one is one entry, while `llamacpp` (probing and building a pi-ai provider for the server) is in `src/llm/llamacpp.ts` and the `faux` dummy connection with its scripted replies in `src/llm/fauxConnection.ts`. A fresh database has no connection; the root route redirects to `/setup` until one exists, and the same `ConnectionSetup` component sits behind the settings' Add button. It probes the usual llama.cpp ports, offers a model picker when a server runs in router mode with several models (their context size then comes from the `--ctx-size` in the listing's launch arguments, since it is only in `meta.n_ctx` once loaded, and is unknown without one, which hides the context gauge), and tests a connection before saving it, with a tiny completion for hosted providers since their listing endpoints do not necessarily validate the key.
- Rewrites (`Llm.rewrite`) and continuations (`Llm.continue`) send the chain up to and including the reply plus an instruction as a final user message, without tools, since pi-ai has no prefill. A rewrite becomes a sibling of the reply, a continuation is appended to it in place with `joinContinuation` deciding the spacing.
- Use the `useLlm()` hook to access it from components.
- Which model the active connection serves is tracked by `ActiveModelStore` (`src/llm/ActiveModelStore.ts`), which the `Llm` asks before each request and which forgets the model on its own when the active connection changes or a request fails. Components read it with `useActiveModel()` (suspends via `use()`) and get the store for retrying or testing a connection with `useActiveModelStore()`, both from `src/llm/ActiveModelProvider.ts`. Unlike `useLlm()`, these do not re-render when a generation starts or ends.
- Logging goes through logtape via `getLogger(...)` in `../src/app/logging.ts`, which configures it. Every query (`app.sql`) and every complete prompt sent to the model (`app.llm.prompt`) are logged at trace level, which nothing shows by default; set the root level to `"trace"` there to see them. The renderer's console output is forwarded by main to the terminal and `app.log`. Production logs at info level and must never contain user data (message text, memories, prompts, query parameters, file names): log those at debug level or not at all. Ids, counts, model ids, durations and error messages are fine.
- Personas are who the user plays, rows in the `persona` table listed in settings at `/settings/personas` and edited on a form page like characters. A database always has one (the migration inserts "User") and the last cannot be deleted. The new conversation screen picks one, defaulting to the character's newest conversation's persona, and copies its description into the frozen prompt; `conversation.persona_id` only supplies the name for the `{{user}}` macro, read live so renaming applies to old text, with "User" as the fallback for a deleted persona. See `src/prompt/personas.ts`.
- Everything that steers a conversation (system prompt, temperature, sampling parameters) is copied into the `conversation` row when it starts and is frozen from then on. The defaults come from the `model_profile` matching the model id, see `src/prompt/modelProfiles.ts`, and are edited in React state on the new conversation screen before the first message is sent.


## UI components

Stock Mui components with the theme in `../src/ui/theme/muiTheme.tsx`, plus a few custom ones in `src/ui`. The colors, font and corner radius come from a row of the `theme` table as a JSON definition in the shape of Mui's theme options, everything else about the theme is fixed in code. The TypeBox schema in `src/ui/theme/themeDefinition.ts` validates imported theme files and is written out as a JSON Schema for editors with `npm run generate:theme-schema`; an example theme is in `docs/themes`. Themes are picked, imported, exported and deleted in the settings' Themes category at `/settings/themes`, which shows the components for judging a theme. Importing a file named like an existing imported theme replaces it; the built-in ones (`theme.builtin`) cannot be replaced or deleted. A fresh database has no theme picked, and the first start takes Sepia or Umber to match the system's light or dark setting. The built-in themes are in `themeDefinition.ts`; the serif ones use Google Fonts bundled from `@fontsource-variable/*` packages, imported in `src/renderer.tsx` so they work offline, and a theme file can name any of those families. TypeBox is the schema library throughout, also for the tools handed to the model.

- `TextField`, `Checkbox` and `Select` wrap Mui's with the value itself in `onChange`, which `useForm` needs. `DialogWithClose` is Mui's Dialog with a title row and close button, used with Mui's `DialogContent` and `DialogActions`. `DropdownButton` is a button opening a Menu of Mui `MenuItem`s. `FieldRow` is the row for a field with a button beside it, `Pager` the previous/next arrows around "2 / 5", `CardSection` a labelled part of a Card, `EmptyState` the centered text for an empty list, `PageHeader` the top row of every page, and `SuggestionCard` a suggestion from the model with a line to have it changed. `src/ui/message` renders message text with the roleplay formatting, the thinking block and example dialogue. Components that read the database or talk to the model stay in `src/pages`, with handlers passed into the ui components as props. Pages are grouped by feature there (`characters`, `conversation`, `personas`, `settings`, `themes`), each folder holding the page and the components only it uses; what several features share, like `PortraitAvatar` and `MemoriesDialog`, sits at the top of `src/pages`.
- Settings is a sidebar of categories beside the selected one at `/settings/:category`, laid out like the characters page. `SettingsPage.tsx` holds the category list and renders the section for the route; each section brings its own `PageHeader` with the actions belonging to it. The Personas and Themes sections stay in their feature folders, and `/settings` redirects to the first category.
- Icons come from lucide-static through the generated `src/ui/icons/Icons.tsx`. They take Mui's icon props, e.g. `<SearchIcon fontSize="small" />`, and inherit the text color.
- Navigation is by `href` on Mui's buttons, menu items and links: the theme routes them through wouter with `src/ui/theme/MuiWouterLink.tsx`. Routes live in the URL hash.
- Pages are a `Stack` with a `PageHeader` and a `ScrollArea` for the content, the only thing on a page that scrolls.
- Layout goes through `sx`, Mui 9 has no system props on components.
- UI components can be unit tested with Testing Library when it makes sense to do so, see the existing tests for how. Test files that render need `// @vitest-environment jsdom` at the top. Keep tests focused on functionality and not styling.
- It's fine to just write out database queries in components and handlers, they don't have to be extracted into helpers immediately.
- Forms with a submit step use `useForm` from `src/ui/form/useForm.ts`: spread `form.field("name")` onto inputs and `form.submitButton` onto the button. Components that save on every change write to the database directly instead.


## Code style
- In conditions, prefer `x` and `!x` over `x !== undefined` and `x === undefined` for objects, arrays, functions, and strings we control that are never empty (ids, names, paths, messages). Keep the explicit comparison for numbers, user-entered strings where empty is a value, and wherever `null` and `undefined` mean different things.
- Don't use the ternary operator to render either one component or another, write out the condition for both branches.
- Only export variables that are actually used in other files.


## Comments
- Keep comments short and straightforward.
- Comments must add useful non-obvious information or context. Don't just restate the variable name or its type with more text.
- Don't comment how code used to be, or the discussion that led to it.
- Put units like seconds in the variable name itself, not a comment.
- The project uses 120 character length lines for code, use the same for multiline comments.


## Verification
- After changing Typescript files, you can automatically fix minor issues with `npm run fix` and then afterwards verify changes with `npm run check` (Typescript, Oxlint, Oxfmt).
- Run tests with `npm run test`. The end-to-end tests in `../test/e2e` drive the app in Electron with Playwright and run separately with `npm run test:e2e`; keep them to a smoke test of what unit tests cannot cover.
- To look at a screen, run `npm run agent:screenshot -- /some/route name.png [testId to wait for]`. It seeds a fresh database from `../test/support/testData.ts`, opens the app at the route offscreen and writes the image to `target/seeded/`. `{name}` in the route is replaced with a seeded id, e.g. `"/conversations/{conversation}"`, quoted since PowerShell eats braces. `../test/e2e/launchApp.ts` does the launching and can be used from a script for clicking around too.
- To click around in the app, run `npm run agent:debug -- /some/route` in the background, which starts it offscreen on a seeded database with the devtools protocol on port 9333, then drive it with `npx playwright-cli attach --cdp=http://localhost:9333` followed by `snapshot`, `find`, `click`, `screenshot` and so on. Snapshots go to `target/playwright` through `.playwright/cli.config.json`; give screenshots a `--filename` under `target` too. Finish with `npx playwright-cli detach` and stop the app.
- The seed in `../test/support/testData.ts` inserts rows directly and covers states the app cannot produce on demand. Extend it when adding tables or states; never move app code into helpers just so a script can reuse it.


## Other
- Npm scripts produce compact output when run by an agent, so run them without piping through tail/head.
- When adding unit tests put them in one test file per source file, mirroring the `src` folders under `test`. Shared helpers go in `test/support`, and anything that starts the app in `../test/e2e`.
- Only add tests for infrastructure that will stay stable, not for features that are obviously heavily changing.
- Put temporary files in a subfolder in the `target` folder.
- Save findings about library usage, bugs and similar in files in the project `.claude` folder rather than memory.
