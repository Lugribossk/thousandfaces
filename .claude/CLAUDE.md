# Project overview

An experiment with creating an LLM chat app with gpuix. Also a testbed for how a larger application build with this stack could work and what patterns would be useful there.

Since it uses gpuix that means there's a single Bun/Node process that both does "backend" stuff like access the database and renders React components. They then get displayed via gpuix's custom React reconciler that paints to the GPU directly.

- gpuix documentation: https://raw.githubusercontent.com/remorses/gpuix/refs/heads/main/README.md
- gpuix is still early and a bit buggy. If something doesn't work as expected that is likely why. Known gpuix quirks and workarounds are collected in [gpuix-quirks.md](gpuix-quirks.md).
- Node.js/Bun usage is a bit of a mixed mess. Avoid Bun-only apis so the project can run with both for now .


## Database

Sqlite via a wrapper for Kysely that makes queries synchronous. This means it can be used inside React components in a radical departure from how things are normally done. Use the `useDb(...tables)` hook when doing so which also takes care of rerendering when tables are updated.

- Run `npm run generate:schema` after updating migrations to re-generate the schema types.
- This is an experiment with no users or data so just edit the initial migration instead of creating new ones for now.


## LLM interaction

- @earendil-works/pi-ai documentation: https://raw.githubusercontent.com/earendil-works/pi/refs/heads/main/packages/ai/README.md


## UI components

Gpuix only ships primitive building blocks so we have to build our own simple UI component library. It's modeled after Mui with the components, props and theme system. But is also deliberately only a small subset and with divergences to make it simpler to use.

- UI components can be unit tested when it makes sense to do so, see the existing tests for how. Keep tests focused on functionality and not styling.
- Don't use the ternary operator to render either one component or another, write out the condition for both branches.
- It's fine to just write out queries in components and handlers, they don't have to be extracted into helpers immediately. Duplication is fine too.


## Comments
- Keep comments short and straightforward.
- Comments must add useful non-obvious information or context. Don't just restate the variable name or its type with more text.
- Don't comment how code used to be, or the discussion that led to it.
- Put units like seconds in the variable name itself, not a comment.
- The project uses 120 character length lines for code, use the same for multiline comments.


## Other

- When adding unit tests put them in one test file per source file.
- Only add tests for infrastructure that will stay stable, not for features that are obviously heavily changing.
- Only export variables that are actually used in other files.
- After changing Typescript files, you can automatically fix minor issues with `npm run fix` and then afterwards verify changes with `npm run check` (Typescript, Oxlint, Oxfmt).
- Put temporary files in the `target` folder.
- To look at a screen, launch the app from a script with `launch()` from `@gpuix/react/automation` (run with `GPUIX_BACKGROUND=1`) and take a screenshot; `bun src/main.tsx --db <file> --path /some/route` opens it at a route with a seeded database, since clicks are not possible in the live window.
- Save findings about library usage, bugs and similar in files in the project `.claude` folder rather than memory.
