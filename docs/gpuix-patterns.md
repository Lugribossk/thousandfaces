# Patterns from the gpuix examples

What the gpuix repository's own examples (`https://github.com/remorses/gpuix/tree/main/examples`, `example-app`) do that thousandfaces does not yet, or
does differently. Verified against the source of @gpuix/react 0.7.0 in `packages/react/src`. Things already covered in
[gpuix-quirks.md](gpuix-quirks.md) are only mentioned where the examples add something.

## 1. Virtual list usage

Every example transcript is a bare `<virtual-list>` with rows as direct children, no wrapper component.

- **Children mode everywhere.** `chat.tsx` (1000 turns), `infinite-chat.tsx`, `example-app/app.tsx` and the browser
  entries all map an array straight into children. The `itemCount`/`windowStart` mode (`types/host.ts:470-480`,
  requires `estimatedItemHeight`) is used only in `__tests__/virtual-list.test.tsx:241-398` and
  `__tests__/highlight.test.tsx:326-412`: React mounts a slice of rows keyed by absolute index and passes the total
  count, and gpui keeps estimated heights for unmounted rows. `components/index.ts:60-64` explains why no wrapper
  exists: a generic wrapper cannot know when to widen its own window. `example-app/README.md:42-45` says React still
  mounts every child in children mode, so only lists of thousands need the windowed mode. thousandfaces' longest list
  is one conversation, so children mode stays right.
- **estimatedItemHeight:** 220 for the chat transcript (rows hold markdown, code cards and diffs, `chat.tsx:788`), 150
  for infinite-chat message rows (`infinite-chat.tsx:385`), 48 for one-line todo rows (`app.tsx:512`). The tests use
  the true fixed row height (40). thousandfaces uses 100 for message bubbles, in the same range.
- **overdraw** is a prop thousandfaces does not set. `chat.tsx:787` uses `overdraw={240}` (pixels of rows built beyond
  the viewport) to smooth scrolling; `infinite-chat.tsx:389` uses `overdraw={0}` deliberately so the edge row is only
  built when it is on screen. Default is neither; the perf tests always pass 0 so measurements are of visible rows.
- **alignment/followTail:** `infinite-chat.tsx:384` uses `alignment="bottom"` without `followTail` because it is a
  history browser. `chat.tsx` uses neither; instead it scrolls to the last row from an effect whenever the row count
  changes (`chat.tsx:1809-1817`): `renderer.scrollToItem(listRef.current.id, rowCount - 1)` with a `skipScroll` ref
  so the first mount does not scroll. `virtual-list.test.tsx:218-239` and `:443-464` are the followTail contract: an
  appended row stays in view, also while the list is shorter than the viewport. thousandfaces' `followTail` on
  `ConversationPage.tsx:323` matches that.
- **Refs and ids:** the list `ref` is a `PublicInstance` whose `.id` is what `renderer.scrollToItem`,
  `getListScrollTop` and `getScrollOffset` take (`chat.tsx:782`, `infinite-chat.tsx:473`). `useGpuix().renderer`
  exposes those methods at runtime; the examples guard with `renderer?.scrollToItem?.(...)` because the type is
  optional. thousandfaces' `VirtualList` does not forward a ref, so a page cannot scroll programmatically yet.
- **scrollToItem(id, index, offsetInItem)**: a negative offset anchors the viewport above the item and gpui measures
  the rows above to resolve it (`host.ts:593-596`, `virtual-list.test.tsx:135-149`). infinite-chat uses this to keep
  the message under the reader pixel-stable when a page is prepended (`infinite-chat.tsx:497-506`).
- **onVisibleRange:** `event.startIndex`/`event.endIndex` are fractional row indices (`infinite-chat.tsx:553-567`).
  It is used only to detect "the edge row is on screen", not to window React.
- **Two commits for insert plus evict.** `infinite-chat.tsx:476-488`: gpui diffs child ids as one contiguous splice,
  so inserting at one end and removing at the other in the same commit resplices the whole list and drops every
  measured height. The example uses two `flushSync` calls to keep each commit a pure insert or a pure remove.
- **Streaming into the last row:** none of the examples stream. Turns are static strings; `chat.tsx` appends whole
  user turns. The only streaming-related material is the plan in `docs/native-text-components-plan.md:364-393`
  (a `streaming` prop for `<markdown>` with marker repair and fade-in), which was explicitly deferred and is not in
  0.7.0.
- **Keys and identity:** `infinite-chat.tsx:397` keys rows by message id and gives each row `testId={`message-${id}`}`;
  `chat.tsx:799` keys by index because turns never move. `chat.test.tsx:292-303` asserts the list's child element ids
  are unchanged after unrelated state changes (sidebar collapse), which is how to check rows are not remounted.
- **Memoization:** `infinite-chat.tsx:278,335,364` wrap `MessageRow`, `EdgeRow` and the whole `Transcript` in `memo`,
  and `useMemo` the flattened messages array (`:449`) so chrome state (loading flag, route text) does not re-render
  rows. `chat.tsx:775` memoizes `Transcript` too. thousandfaces' `MessageBubble` is not memoized and gets fresh
  closures (`onRegenerate`, `onDelete`, `names`) on every page render, so a streaming update every 100 ms re-renders
  every mounted bubble.
- **Row width:** rows are laid out at list width. `chat.tsx:674-704` centers content by giving each row
  `width: '100%'` plus an inner `width: CONTENT_MAX_WIDTH, maxWidth: '100%'` box; `example-app/app.tsx:249-251` caps
  the column one level inside the row, not on the row. First/last rows get extra padding through style variants
  (`ROW_STYLE_FIRST`, `ROW_STYLE_LAST`) hoisted to module constants so the style object identity is stable.
- **Scrollbar:** no example draws one. `<virtual-list>` paints its own; `overflow: scroll` divs paint none.
- **Empty state** is rendered instead of the list, not inside it, because a row sizes to its content and cannot center
  vertically (`app.tsx:347-368, 508-510`).

## 2. Performance techniques

- **Measure with a flush.** `timeline.perf.test.tsx:6-15, 111-132` and `testing.ts:278-303`: `dispatchScrollWheel()`
  and `dispatchMouseMove()` skip the surrounding flushes, so a sample must add `renderer.flush()` or it measures only
  the React update. The first version of the file reported 0.6 ms for a 100 ms case. `chat.perf.test.tsx:5` says the
  wheel already draws in the chat case, but the timeline file is the corrected guidance.
- **Idle flush is a metric.** `chat.perf.test.tsx:131-141` samples 40 `renderer.flush()` calls after warmup and
  budgets p95 8 ms, max 16 ms for 1000 turns. `profile-chat-scroll.tsx:22-31` does the same standalone under
  `bun --cpu-prof`.
- **Budgets with percentiles**, `report()`/`expectBudget()` helpers that log p50/p95/max and only assert when not
  throttled (`chat.perf.test.tsx:48-104`). `THROTTLE=utility` re-execs under macOS `taskpolicy`
  (`cpu-throttle.ts`), Windows gets nothing.
- **Perf tests are excluded from the normal run** by glob: `"test": "vitest run --exclude '**/*.perf.test.tsx'"`
  and `test:perf` runs them explicitly (`examples/package.json:9-10`).
- **Overlay stats through the API:** `renderer.resetDebugFrameOverlayStats()` then `getDebugFrameOverlayStats()`
  gives `p90Ms`, `maxMs`, `samples` (`chat.perf.test.tsx:146-166`), so the frame overlay numbers can be read in a
  test rather than eyeballed. `debugFrameOverlay: 'full'` in render options shows them live.
- **memo removes React work, culling removes GPUI work.** `timeline.tsx:663-667, 847-850` and
  `timeline.perf.test.tsx:160-173`: with `memo(ClipLayer)` a pan costs three style mutations in React, but GPUI still
  lays out every retained child, so the cull-off control is 10x slower. Handlers are kept referentially stable by
  reading live values from a ref (`live.current`) instead of closing over state.
- **Hoisted style constants** (`chat.tsx:674-732`, `timeline.tsx:573-581`) so `setStyle` payloads and
  reconciliation see the same object. `bench-serialization.ts:309-323` notes that `commitUpdate` always resends
  `newProps.style` and an inline literal is a fresh object each render.
- **Parse cache for markdown:** `chat.tsx:1721-1729` caches `mdxParse` output per source string in a module `Map`.
- **Serialization findings** (`docs/serialization-benchmark.md`): codecs do not matter, styles are interned in Rust,
  the cost is per element count. Nothing actionable for an app beyond fewer host nodes.

## 3. Message rendering

- **Two markdown paths.** `native-text.tsx:160-162` uses the native `<markdown source theme onLinkClick>` (one host
  node, pulldown-cmark in Rust, GFM tables/strikethrough/task lists, `onLinkClick` gives `event.value` URL).
  `chat.tsx:1731-1769` uses `safe-mdx` to turn markdown into ordinary `<div>`/`<text>` nodes with a component map
  (`SAFE_MDX_COMPONENTS`, `:1608-1719`), which allows custom components and React state inside a message at the cost
  of many host nodes. The table inside `SAFE_MDX_STRESS` (`chat.tsx:335-339`) states the tradeoff: native markdown is
  the default transcript path and the cheapest paint. `chat.test.tsx:65` asserts `findByType('markdown')` is empty
  for the safe-mdx path, which is how to tell them apart in tests.
- **Paragraph wrapping under safe-mdx** needs care: a single string child becomes one `<text width: 100%>`, mixed
  inline children become a `flexWrap: 'wrap'` row of `<text>` spans (`chat.tsx:1578-1606`), and lists put the marker
  and body in a row with `minWidth: 0` on the body (`:1639-1654`). `chat.test.tsx:135-161` checks a long list item
  stays inside a 280 px column using `getElementBounds`.
- **`<code>` paints glyphs only** (`host.ts:497-518`, `native-text.tsx:94-132`): no fill, border, radius, padding or
  header. Both examples wrap it in a card div with a language header strip. Props: `code`, `language` (beats `path`),
  `showLineNumbers`, `theme`. Lines never wrap; the block scrolls horizontally by itself.
- **`<diff patch wordDiff theme>`** (`chat.tsx:809`); `scroll` makes it its own virtualized scroller and must be off
  inside another list (`host.ts:527-532`, `native-text.tsx:157,165-171`). `onLineClick`, `onToggleFile`.
- **Theme wiring:** one `GpuixTheme` object (`CHAT_THEME`, `chat.tsx:126-149`) is passed to `<textarea>`, `<code>`
  and `<diff>`. It carries colors plus `metrics` (`mdTextSize`, `mdLineHeight`, `codeLineHeight`,
  `diffLineHeight`, heading sizes, `host.ts:240-305`), so row heights are tuned from React. thousandfaces'
  `toNativeTheme` covers colors only.
- **Streaming display:** not shown by any example; `<markdown source>` is a plain prop, so re-rendering it with the
  longer string each tick is the only available mechanism.
- **Selection:** `userSelect: 'none'` is set on every chrome container (sidebar, header, composer, footer,
  `chat.tsx:506,838,1281,1386`) so a drag only ever selects message text; `chat.test.tsx:208-217` asserts it with
  `renderer.dragSelect(x1,y1,x2,y2)`.

## 4. Text input patterns

- `<textarea value minRows={1} maxRows={3} autoFocus theme onChange onSubmit>` is the composer (`chat.tsx:1299-1320`).
  `onSubmit` fires on Enter and the handler reads `event.value ?? value`; the send path trims and ignores empty text.
  `example-app/app.tsx:315-324` does the same with `<input>` and shows `theme={{ caret: C.accent }}` for the caret
  color alone.
- The textarea is unstyled (`backgroundColor: '#00000000', borderWidth: 0`) inside a decorated container, so the
  border and radius belong to the wrapper, as in thousandfaces' `TextField`.
- **Chips under the composer** are the `Select` primitive from `@gpuix/react` (`SelectTrigger` with a state-dependent
  style function `style={(state) => ({... state.open ...})}`, `SelectContent side="top"`, `SelectLabel`, `SelectItem`
  with a render-prop child receiving `{selected, highlighted}`, `chat.tsx:946-1206`). Menu rows use the native `hover`
  style key.
- No example uses `onKeyDown` on inputs, IME insets (`useWindowInsets().ime.bottom` as `paddingBottom`,
  `chat.tsx:1805,1857`) are the only keyboard-related layout.
- Search field with a clear button: `mail.tsx:803-839`.

## 5. Layout and styling idioms

- **Palette as a flat `C` object** of hex strings with alpha suffixes (`#E6EAF20D`), one per example; every `<text>`
  sets `color` because GPUI does not inherit it (`app.tsx:27-30`, `example-app/README.md:91-93`).
- **Font per target:** `'Helvetica'` on desktop, `'IBM Plex Sans'` in the browser (`chat.tsx:86`); `FONT_MONO` is
  `'Menlo'`. macOS assumptions throughout; nothing about Windows fonts or DPI. `native-text.tsx` is about the native
  text elements, not text rendering or DPI.
- **Hover/active** through the style keys `hover: {backgroundColor}` and `active: {backgroundColor}`, disabled by
  passing `undefined` when dimmed (`chat.tsx:376-377`). `counter.tsx:83-84` is the only JS `onMouseEnter` hover and
  `example-app/app.tsx:236-283` uses it to mount a button strip on hover; both are the pattern quirks.md warns about.
  `SelectTrigger` accepts a function style for open state.
- **Window options** (`chat.tsx:1904-1916`, `blurred-window.tsx:135-147`, `mail.tsx:1230-1240`):
  `titlebarTransparent: true`, `windowBackground: 'blurred' | '#hex'`, `trafficLightX/Y`, `appName`, `minWidth`,
  `minHeight`, `debugFrameOverlay: 'full'`, `focus: process.env.GPUIX_BACKGROUND !== '1'`. With a transparent
  titlebar the app draws a `TITLEBAR_HEIGHT` (48) row itself and leaves `TRAFFIC_LIGHT_CLEARANCE` (86 on darwin, 8
  to 20 elsewhere) at the left; the sidebar toggle and back/forward buttons live in that row.
- **Sidebar collapse** animates an outer clipping `motion.div` width (`initial={false}`, `transition 0.2s easeOut`)
  around a fixed-width sidebar so text does not reflow (`chat.tsx:1831-1849`, `app.tsx:409-422`).
- **Frozen panes with React-owned scroll:** `timeline.tsx:12-24` explains that a native scroller moves on the wheel
  frame while JS reacts a frame later, so panes that must move together read one `onScroll` and translate absolutely
  positioned children by `-scrollX/-scrollY` with `pointerEvents: 'none'` on the translating wrapper.
- **Pointer capture:** an element with both `onMouseDown` and `onMouseMove` keeps receiving moves and the up after
  the pointer leaves it and the window (`timeline.tsx:26-37`), so drags need no overlay.
- **Images:** `<img src objectFit="cover">` with remote URLs and `borderRadius` on the img (`mail.tsx:169-178`).
- **Text overflow:** `whiteSpace: 'nowrap', textOverflow: 'ellipsis', minWidth: 0, flexShrink: 1` on titles.

## 6. Testing patterns

- **Guard on the native renderer:** `const describeNative = hasNativeTestRenderer ? describe : describe.skip` in every
  file. thousandfaces tests assume it is present.
- **Two drivers in one test:** `createTestRoot()` for synchronous inspection (`renderer.getPaintedText()`,
  `getAllText()`, `findByType`, `findByTestId`, `getElementBounds`, `captureScreenshot`, `nativeSimulateKeystrokes`,
  `nativeSimulateScrollWheel`, `scrollToItem`, `dragSelect`) plus `connectTest(renderer)` for the locator API
  (`click`, `hover`, `fill`, `press`, `wheel`, `dragBy`, `dragTo`, `bounds`, `textContent`, `count`, `waitFor`,
  `getByText`, `app.mouse.*`, `app.clock.*`). `../test/utils.tsx` already returns both.
- **`getPaintedText()` vs `getAllText()`:** painted is what the last frame drew, so a virtual list's culled rows are
  absent from it and present in `getAllText()` (`chat.test.tsx:191-206`, `virtual-list.test.tsx:267-298`). Inline
  snapshots of painted text are the main assertion style (`example-app/app.test.tsx`).
- **Async state with vitest:** `vi.waitFor(() => { renderer.flush(); expect(...) })` polls until a promise-driven
  update has landed (`infinite-chat.test.tsx:17-22`). This is the shape for asserting on a streamed reply.
- **Deterministic motion:** `await app.clock.pause()`, `clock.set(t)`, `clock.fastForward(ms)`, `clock.resume()`
  freeze native animations for screenshots and timing (`chat.test.tsx:305-327`, `chat.perf.test.tsx:229-238`,
  `example-app/screenshot.ts:28`). thousandfaces' `screenshot.ts` sleeps one second instead.
- **Pixel-stability assertions:** read `getElementBounds(row.id)` before and after an async change and require the
  y to move at most 1 px (`infinite-chat.test.tsx:150-158`).
- **State readouts as text:** `timeline.tsx:1434-1445` paints `x=.. y=..` into `<text testId="readout">` and tests
  parse `textContent()` (`timeline.test.tsx:106-114`), avoiding screenshot comparison.
- **Window size is what the platform granted**, not what was requested; `timeline.test.tsx:35-37` probes
  `createTestRoot(REQUESTED).renderer.getWindowSize()` once and derives every hit point from it.
- **Live window tests** with `launch({command: 'bun', args: [...], env: {GPUIX_BACKGROUND: '1'}})` do click, fill and
  press in `chat.test.tsx:29-54`; quirks.md records clicks crashing on Windows, so this is macOS-only evidence.
- **Screenshots** go to `examples/screenshots/` next to the tests, created with `mkdirSync` because native does not
  create the folder (`diff.test.tsx:25-31`).
- **Entry-point guard** so tests can import the app: `Bun.isStandaloneExecutable || Bun.main === import.meta.path`
  (`chat.tsx:1897-1900`). thousandfaces renders unconditionally in `src/main.tsx`.

## 7. Build and bundling

- `compile-chat.ts` calls `Bun.build({entrypoints, compile: {outfile, target?, windows: {icon, hideConsole: true,
  title, publisher, version, description}}, minify: true})`, builds `.ico` from an SVG with `rsvg-convert` and
  `magick` when present, and wraps a macOS `.app` with an Info.plist. Icons and the app wrapper are skippable via
  `COMPILE_SKIP_ICONS`/`COMPILE_SKIP_APP`; `COMPILE_TARGET` cross-compiles. thousandfaces' `src/build.ts` is the same
  call with `bytecode: true` and the Windows metadata commented out; `hideConsole: true` is the one option it lacks.
- `example-app/package.json` keeps `build` as a one-liner: `bun build --compile app.tsx --outfile dist/todo`.
- `../tsconfig.json` sets `noEmit` so an accidental `tsc -p .` does not litter `.js` files, and `jsxImportSource:
  "@gpuix/react"`.
- SVG icons are imported as text with `with { type: 'text' }` and passed to `<svg source>` (`chat.tsx:30-57`);
  `example-app/assets.d.ts` declares the module type.

## 8. Other notable things

- **Hot reload:** `web-chat.tsx:7-11` warns not to add `import.meta.hot.accept` for a dependency that already
  self-accepts, because Bun runs both and remounts over a successful refresh. `render()` remounts on the same window
  under `bun --hot` (`renderer.ts:198-255`, `chat.test.tsx:257-282` tests that the tree stays painted).
- **Find-in-page:** the `highlight` prop on any container (`{query, activeIndex, matchIndexOffset, color}`) paints a
  wash behind matches, `useTextSearch` drives it, `onHighlight` reports the count (`host.ts:307-352`,
  `chat.perf.test.tsx:179-221`). For a virtual list in windowed mode `matchIndexOffset` is a match count, not a row
  index (`highlight.test.tsx:322-412`).
- **Links inside native markdown** arrive as `onLinkClick(e.value)`; infinite-chat routes `/messages/<id>` through it
  and fetches a page `around` the target, then `scrollToItem` to it (`infinite-chat.tsx:532-551`).
- **Pagination as rows:** the loading indicator is a fixed-height `EdgeRow` inside the list, present while a cursor
  exists and removed at the true end, so the reader sees empty space rather than a spinner overlay
  (`infinite-chat.tsx:329-359`).
- **Routing** is React state in every example; no router library. **Error handling:** none beyond
  `installRuntimeErrorHandlers` inside `render()`.
- **Keyboard shortcuts:** none in the examples. `RenderOptions` accepts `onKeyDown`/`onKeyUp` (`renderer.ts:181`).
- `web.css:28-44` and `web.ts` concern the browser build only.
