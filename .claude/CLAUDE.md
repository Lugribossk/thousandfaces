# Project overview

An opinionated LLM chat app with Electron, React and Mui. Similar to SillyTavern: the user roleplays with an LLM-driven character. The main target is a local LLM served by llama.cpp, other providers work through the same @earendil-works/pi-ai library.
Deliberately simple and straightforward to get started with and use, with pre-set features that work well rather than customizability.

The renderer does almost everything, including database access. The preload opens the Sqlite file and exposes it through the context bridge (`src/electron/sqliteWrapper.ts`), main only handles things like file dialogs and the CSP.


## Electron
- The renderer has no Node. Anything needing it goes through the preload or main. Use `src/data/bytes.ts` instead of Buffer.
- Never render untrusted text as HTML, only as React elements.
- Main takes `--db=<file>`, `--path=<route>` and `--headless` arguments for scripts that drive the app, see `test/e2e/launchApp.ts`.
- Main can also install llama.cpp into the data folder, or find one the user installed, and run it as a child process, in `src/electron/servers`. It only starts an executable it installed, found or had picked in its own dialog, with arguments it makes itself from the model tier the renderer asks for. The renderer's `ManagedServerStore` decides when it runs: while the active connection is one with `managed` set. Versions and hashes are pinned in `llamacppBuilds.ts`, see [local-server-install-notes.md](./docs/local-server-install-notes.md).


## Database
- Sqlite via a wrapper for Kysely that makes queries synchronous. This means it can be used inside React components in a radical departure from how things are normally done.
- Use the `useDb(...tables)` hook to access the database, which also takes care of re-rendering when tables are updated. Writing queries inline in components and handlers is fine.
- Files are in `src/db`.
- Run `npm run generate:database-schema` after updating migrations. Document tables and columns in the `comments` map in `src/db/schemaComments.ts`, keep migration comments to the DDL itself.
- Users keep their data across versions, so a migration that has been in a release is never edited, the initial one included. Schema changes go in a new migration file listed in `src/migrations/migrations.ts`. The migrator runs all pending migrations in one transaction with foreign keys off and checks them before it commits. So a migration must not start its own transaction or change pragmas, can drop a table to rebuild it, and has to delete or update the rows that point at rows it deletes itself, as `ON DELETE` does not fire. Before migrating an existing database the app copies it to `data/backups`.


## LLM interaction
- LLM interaction via the @earendil-works/pi-ai library. The main target is a local LLM with e.g. Llama.cpp, but pi-ai makes other providers easy so we might as well have support for that too.
- @earendil-works/pi-ai documentation: https://raw.githubusercontent.com/earendil-works/pi/refs/heads/main/packages/ai/README.md
- Non-obvious pi-ai behaviors found so far are collected in [pi-ai-notes.md](./docs/pi-ai-notes.md). How local models behave with tool calls is measured in [tool-call-findings.md](./docs/tool-call-findings.md), and in non-English conversations in [language-findings.md](./docs/language-findings.md).
- Files are in `src/prompt` for what gets said to the model (system prompt parts, tools, suggestion utilities). And `src/llm` for sending prompts and streaming answers, connections to providers.
- Components get the shared `Llm` with `useLlm()`. It streams replies into the `message` table so the UI just reads rows. `useActiveModel()` and `useActiveModelStore()` give the model of the active connection without re-rendering on generation.
- `src/prompt` must not import `src/llm` beyond token estimators and JSON parsing; utilities take a `Completer` instead.
- Every text the app itself says to the model (instructions, section headers, tool descriptions and results) is a constant or function in `src/prompt/promptTexts.ts`. The defaults of texts stored in the database (profile prompts, prompt snippets) are in `src/prompt/promptTextDefaults.ts`, which the initial migration seeds from.
- Everything that steers a conversation (system prompt, sampling parameters, persona description) is copied into the `conversation` row when it starts and frozen from then on. Defaults come from the `model_profile` matching the model id.
- TypeBox is the schema library throughout, also for the tools handed to the model.
- Logging goes through logtape via `getLogger(...)` in `src/app/logging.ts`. Queries and complete prompts are logged at trace level, which nothing shows by default. The settings promise that warnings and errors hold no personal data, so info level and up must never contain user data (message text, memories, prompts, query parameters, file names): log those at debug or not at all. Ids, counts, model ids and durations are fine. So are error messages, as long as the app never puts user data into the ones it writes. Error texts from servers can repeat the request, so they go at debug. Main applies the level setting to everything it writes to `app.log` and writes the home folder as `~`, see `src/electron/mainLogging.ts`.


## UI
- Stock Mui components with the theme in `src/ui/theme/muiTheme.tsx`, plus custom components in `src/ui`. Check there before writing a new one. `TextField`, `Checkbox` and `Select` wrap Mui's with the value itself in `onChange`.
- Colors, font and corner radius come from a row of the `theme` table in the shape of Mui's theme options, everything else is fixed in code. Run `npm run generate:theme-schema` after changing `src/ui/theme/themeDefinition.ts`.
- Forms with a submit step use `useForm` from `src/ui/form/useForm.ts`: spread `form.field("name")` onto inputs and `form.submitButton` onto the button. Components that save on every change write to the database directly.
- Pages are a `Stack` with a `PageHeader` and a `ScrollArea` for the content, the only thing on a page that scrolls. Each feature folder in `src/pages` holds its page and the components only it uses, shared ones sit at the top of `src/pages`.
- Icons come from lucide-static through the generated `src/ui/icons/Icons.tsx` and take Mui's icon props. Don't load that entire file into context.
- Navigation is by `href` on Mui's buttons, menu items and links, routed through Wouter. Routes live in the URL hash.
- UI text is translated with react-i18next: `const {t} = useTranslation()` and `t("section.key")`, with the `Trans` component for text around elements. Only the elements go in its children, and the locale file refers to them by index, like `<0>element child</0>`. Keys are nested by feature in `src/locales/en.json`. The `{{char}}` and `{{user}}` macros can be written into a locale file as they are: a placeholder without a value is left alone, so never pass `char` or `user` as an interpolation value.
- Layout goes through `sx`, Mui 9 has no system props on components.

### UI text
- Keep user-facing UI text short and straightforward.
- Reuse existing terminology and vocabulary. Do not invent new active voice versions of these.
- Don't use animate verbs for inanimate objects, anthropomorphism or invent metaphors.
- Passive voice is fine and usually the right choice for what happens to a thing. Use plain verbs: "is", "has", "is used", "is sent", "is replaced", "is deleted".
- Start a sentence with its main point. A reason or condition goes after it with "since", "if" or "when", not in front of it.
- Describe a thing with a noun phrase, not with a clause that ends in a preposition.
- Keep the subject short. When a long clause would come before the verb, turn the sentence around or split it.
- No semicolons or dashes. Don't join two clauses with a colon or comma where a semicolon or dash was wanted. Write two sentences.
- Not all details have to be explained in depth. No long pedantic notes.
- Small font text such as `helperText` or `variant="caption"` should be used sparingly.

| Bad | Good |
| --- | --- |
| A character holds its conversations. | A character has conversations. |
| A new character holds no conversations. | A new character does not have any conversations. |
| The delivery in the clip carries over to every reply. | The delivery in the clip is carried over to every reply. |
| The longest matching pattern wins. | The longest matching pattern is used. |
| On a branch that was swiped away, so it does not apply. | Does not apply since it is on a branch that was swiped away. |
| The situation a conversation starts in. | The starting situation for a conversation. |
| What the model picks the image by. | The model uses this to pick the image. |
| A picture that came with an imported greeting is shown along with it. | An imported greeting can have a picture, which is shown with it. |
| Nothing to summarize yet: the conversation is short enough. | Nothing to summarize yet. The conversation is short enough. |


## Code style
- In conditions, prefer `x` and `!x` over `x !== undefined` and `x === undefined` for objects, arrays, functions, and strings we control that are never empty (ids, names, paths, messages). Keep the explicit comparison for numbers, user-entered strings where empty is a value, and wherever `null` and `undefined` mean different things.
- Don't use the ternary operator to render either one component or another, write out the condition for both branches.
- Only export variables that are actually used in other files.
- Comments must be short and add non-obvious information. Don't restate the name or type, don't describe how code used to be or the discussion that led to it. Put units like seconds in the variable name.
- Use plain language and not metaphors in comments and variable names.
- Lines are 120 characters, also for multiline comments.


## Verification
- After changing Typescript files run `npm run fix`, then `npm run check` (Typescript, Oxlint, Oxfmt).
- `npm run test` runs the unit tests, `npm run test:e2e` the Playwright tests in `test/e2e` that drive the app in Electron.
- To look at a screen, run `npm run agent:screenshot -- /some/route name.png [testId to wait for]`. It seeds a fresh database from `test/support/testData.ts`, opens the route offscreen and writes the image to `target/seeded/`. `{name}` in the route is replaced with a seeded id, e.g. `"/conversations/{conversation}"`, quoted since PowerShell eats braces.
- To click around, run `npm run agent:debug -- /some/route` in the background, which starts the app offscreen on a seeded database with the devtools protocol on port 9333, then drive it with `npx playwright-cli attach --cdp=http://localhost:9333` followed by `snapshot`, `find`, `click`, `screenshot` and so on. Snapshots go to `target/playwright`, give screenshots a `--filename` under `target` too. Finish with `npx playwright-cli detach` and stop the app.
- The test data in `test/support/testData.ts` inserts rows directly and covers states the app cannot produce on demand. Extend it when adding tables or states. Never move app code into helpers just so a test script can reuse it.
- `npm run generate:screenshots` retakes the readme screenshots, using the data in `test/support/showcaseData.ts`. Run it after UI changes that show in them.
- Unit tests go in one file per source file, mirroring `src` under `test`, with shared helpers in `test/support`. Only test infrastructure that will stay stable, not features that are changing heavily. Tests that render need `// @vitest-environment jsdom` at the top and should test functionality, not styling.


## Other
- `npm run build` bundles with Vite, packages with @electron/packager into `target/package` and zips to `target/dist`. The zip is portable, data lands in `data/` next to the exe.
- `.github/workflows/build.yml` runs the checks, tests and a build on Windows, Linux and macOS for every push. To release, bump the version in `package.json`, push a `v<version>` tag, and the workflow attaches the Windows zip to a draft release to publish by hand.
- Npm scripts produce compact output when run by an agent, so run them without tail, head, -Last or similar.
- Put temporary files in a subfolder in the `target` folder.
- Save findings about library usage, bugs and similar in files in the project `.claude/docs` folder rather than memory.
