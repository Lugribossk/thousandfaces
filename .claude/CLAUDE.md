An experiment with creating an llm chat app with gpuix.

Since it uses gpuix that means there's a single Bun/Node process that both does "backend" stuff like access the database and renders React components. They then get displayed via gpuix's custom React reconciler that paints to the GPU directly.

gpuix documentation: https://raw.githubusercontent.com/remorses/gpuix/refs/heads/main/README.md

gpuix is still early and a bit buggy. If something doesn't work as expected that is likely why. E.g. it's currently not possible to click elements in a live app with automation.

## Database

Sqlite via a wrapper for Kysely that makes queries synchronous. This means it can be used inside React components in a radical departure from how tings are normally done. Use the `useDb(...tables)` hook when doing so which also takes care of rerendering when tables are updated.

## LLM interaction

@earendil-works/pi-ai documentation: https://raw.githubusercontent.com/earendil-works/pi/refs/heads/main/packages/ai/README.md

## UI components

Gpuix only ships primitive building blocks so we have to build our own simple UI component library. It's modeled after Mui with the components, props and theme system. But is also deliberately only a small subset and with divergences to make it simpler to use.

UI components can be unit tested when it makes sense to do so, see the existing tests for how. Keep tests focused on functionality and not styling. One test file per source file.


## Other

- Keep comments short and straightforward. Don't mention how code used to be, or the discussion that led to it.
- Only export variables that are actually used in other files.
- Put temporary files in the target folder.

