# gpuix quirks

Non-obvious gpuix behaviors verified by measurement or probing, last checked against 0.7.0. Check here before fighting the framework.

## Layout

- `<text>` in a flex **row** never wraps: its min-content is the full unwrapped line, so flexShrink/flexBasis/width on the wrapper are all floored. Wrap text in a `flexDirection: "column"` div with `minWidth: 0` so the cross-axis stretch gives it a definite width (see `src/ui/Alert.tsx`).
- `position: "fixed"` lays out like `"absolute"`, relative to the parent, not the window. There is no portal API, hence the DialogProvider host pattern in `src/ui/Dialog.tsx`.
- `<text>` with several JSX children (`{a} / {b}`) paints each child on its own line. Build one string with a template literal instead.
- Borders add to auto-sized element height (1px border = 2px taller). Button's outlined variant subtracts the border width from its padding so all variants match.
- `getElementBounds` and automation `bounds()` report the box *inside* the border. To measure an element's exterior size, wrap it in a snug div and measure that.
- The render root keeps only ONE child: two siblings at the root silently drop all but the last. Anything rendering extra top-level nodes must wrap everything in a single full-size div.
- Debug layout with a scratch vitest using `createTestRoot` + `renderer.flush()` + `getElementBounds`; it runs the real GPUI layout headlessly. Create a fresh root per case, a reused root gives stale bounds.

- Inside an `overflow: scroll` div, frame time scales with the number of mounted elements, about 0.12 ms per `<div>` per frame, whether or not they are in view; text length and hover styles do not matter. Measured with the frame overlay while scrolling 80 copies of each: a short `<text>` 5 ms, a wrapped paragraph 6 ms, a bordered filled div with text 15 ms, an IconButton 6 ms, an IconButton inside a Tooltip 16 ms, a two-row TextField 8 ms, and a greeting row of box + two tooltipped buttons 100 ms. The same 80 rows in a `<virtual-list>` measured 1.8 ms with 20 of them in view, so the cost is not the elements themselves but the scrolling div rebuilding all of its content every frame. The fix is the virtual list (see Scrolling), not leaner rows. Re-measure with a throwaway route rendering `Array.from({length: n})` of one element kind.

## Scrolling

- Use `<virtual-list>` (wrapped by `src/ui/VirtualList.tsx`) for anything that scrolls, not `overflow: scroll`. Since every mounted element is built each frame (see Layout), a scrolling div costs frame time for all its rows while the virtual list only builds the rows near the viewport: 80 greeting rows measured 101 ms in a scrolling div and 1.8 ms in a virtual list. Each direct child is one row and rows are measured as they appear, so any content works as long as the rows are direct children; a single wrapping Stack would be one giant row and cull nothing. It takes no `testId` (put it on a wrapper) and has `alignment="bottom"` plus `followTail` for chat threads. Padding set on the list itself is ignored, and rows size to their content rather than stretching to the list width, so text neither wraps nor clips and percentages resolve oddly; `VirtualList` gives every row `width: "100%"` and puts padding and gaps on the rows.
- Neither `overflow: scroll` nor `<virtual-list>` paints a scrollbar. `VirtualList` shows edge fades instead. The top one comes from `renderer.getListScrollTop(id)`, whose `[itemIndex, offsetInItemPx, viewportHeightPx]` is exact and all zero for a list that cannot scroll; the bottom one from the last row's bounds against the viewport, where a row the list has not built returns no bounds and counts as off screen. A freshly mounted row also has no bounds until the next frame, so the list measures again 50 ms after each commit; reading "no bounds" as "off screen" right after a commit put a top fade on lists that could not scroll. It re-measures on the list's `onVisibleRange` event too, which carries `startIndex`/`endIndex` as row indices (exclusive end) and fires from GPUI's scroll handler but not on mount. A thumb sized from that row range was tried and looked wrong: it grows and shrinks while scrolling because rows differ in height. `renderer.getListScrollTop(id)` gives `[itemIndex, offsetInItemPx, viewportHeightPx]` if pixel precision is ever needed.
- The native renderer has `getElementBounds(id)` at runtime even though `NativeRenderer` does not declare it (the automation client calls it). Bounds are current right after a commit, so content height minus viewport height measures the scrollable range without touching the scroll position.
- `renderer.scrollTo(id, 0, -1e7)` clamps and `getScrollOffset` returns the clamped value synchronously, so scroll-to-end-and-back also measures the max offset, but the jump gets painted whenever a frame is already in flight, e.g. mounting from a click or inside `onScroll`. Prefer the bounds.
- `getScrollOffset` is already fresh inside `onScroll`.
- Wheel delta sign follows the pointer: negative deltaY scrolls down. Automation `locator.wheel(0, -200)` scrolls down.
- Only one element may scroll in a hierarchy; nested scrollers steal each other's wheel. This includes `<textarea>` with `maxRows`: once its text overflows it scrolls internally, keeps the wheel even at its end, starts scrolled to the bottom and paints no scrollbar. Leaving `maxRows` out is not unbounded either: the native default caps it at 10 rows, so `src/ui/form/TextField.tsx` passes a huge value instead. Forms with long text live on pages with unbounded textareas (see `src/pages/CharacterPage.tsx`) rather than in dialogs.

## Text styling

- There is no italic: `StyleDesc` has `fontWeight` but no `fontStyle`, and the README lists none. Asking for the italic face by family name (`fontFamily: "Segoe UI Italic"`) silently falls back to the regular face, verified in a screenshot. Set text apart by color or weight instead; the palette has `text.dialogue` and `text.action` for roleplay text.
- One `<text>` has one style, and children of a `<text>` paint on separate lines, so a paragraph mixing styles has to be a `flexWrap: "wrap"` row of one `<text>` per word (a row never wraps text inside an element), with `columnGap` standing in for the spaces. `src/pages/MessageText.tsx` does this for roleplay formatting; the element count is fine inside a virtual list.

## Selection

- `userSelect` inherits like the CSS property. The app root sets `"none"` (`src/Application.tsx`) and the few places worth copying opt back in with `"text"`: message bubbles, alerts and text fields. New copyable text needs the opt-in.

## Events and testing

- The reconciler resends `style` on every commit whatever its identity, but diffs custom props (`theme`, `value`, `source`...) by identity, so a custom prop built inline re-crosses the FFI on every render of that component. `toNativeTheme` caches per theme for this reason.
- A held key cannot be observed from automation: `keyDown` with `isHeld` goes through GPUI's input pipeline rather than the OS key repeat, a screenshot forces a frame, and `getPaintedText` returns nothing on a live window. Real OS key repeats can be produced with `keybd_event` from PowerShell (repeated key downs without a key up) against a focused window, and frame counts read from `Reflect.get(globalThis, "__gpuixRenderHost").renderer.getDebugFrameOverlayStats().frames` inside the app. The screen itself can be captured with `System.Drawing` `CopyFromScreen` from a DPI-aware PowerShell, which unlike GPUI's screenshot shows what was actually presented. Only do either while the app window is the foreground window, checked with `GetForegroundWindow`, since the keys otherwise land in whatever the user is working in.
- Frame time scales with the number of built elements, about 0.03 ms per `<text>` on this machine: the seeded conversation paints in 5 ms, one 330-word reply rendered as per-word text nodes takes it to 13 ms and a 1000-word one to 33 ms, which is longer than the OS key repeat interval and makes a held key look frozen until release. Per-word `<text>` nodes for styled prose are therefore not viable for long messages.
- The native `<markdown>` element does render italics, bold, underlined links and inline code in the theme's `codeText` color, all as one host node (probed with a headless screenshot). It is the only way to get italics.

- `onFocus`/`onBlur` on inputs work in the real window but never fire in the headless test renderer or through automation (click, fill, autoFocus), so focus styling cannot be unit tested. Tooltip `hover()` does work headlessly.
- An `autoFocus` input inside a `<virtual-list>` scrolls the list so the input starts at the top, hiding the rows above it. Leave form fields in lists unfocused.
- `autoFocus` focuses the input without firing `onFocus`, also in the real window. `../src/ui/form/TextField.tsx` initializes its focused state from `autoFocus` to compensate.
- A window rendered with `show: false` never paints, so automation screenshots and element queries time out ("waiting for the automation bounds query"). Keep the window shown and use `focus: false` to stay in the background.
- Automation `click()` on a live window (`launch()`) kills the GPUI UI thread ("The GPUI UI thread stopped during the GPUI UI command"). Screenshots without clicks work. Use headless `createTestRoot` tests for interaction.
- Live-window keystrokes do work: `app.call("keystrokes", {keys: "g"})` reaches the render() `onKeyDown` option and React state updates made from it (like navigating) do not crash. The automation protocol has no evaluate/custom method, so keys are the only live input channel besides launching with `--path`.
- `onMouseEnter`/`onMouseLeave` behave like DOM `mouseover`/`mouseout`, not `mouseenter`/`mouseleave`: a parent gets a leave when the pointer moves onto a child that has its own mouse handlers (the child's enter fires first), and gets no leave at all when the pointer exits from inside such a child. Children without handlers are transparent in the headless renderer, but in the live window `<text>` and padding areas behave differently again. Tracking "is the pointer anywhere in this region" with JS handlers was tried for message controls and abandoned as unreliable; use the native `hover` style key (hit-tested on bounds, children included) on the element itself instead, e.g. dimmed controls that turn opaque on hover.
- `motion.div` takes no `testId`; wrap it in a plain div when a test needs to find it.
- There is no popover primitive, but the `<anchored>` host element the tooltip and select float their content with can be used directly (`src/ui/Popover.tsx`): `deferred` plus `priority={1}` paints it above the virtual list below, and its `onMouseDownOutside` closes it. A press on the trigger while open fires both that and the trigger's click, so the click has to be suppressed with a ref flag the way the select primitive does.
- Clicks do not bubble past a filled element: a child with a `backgroundColor` swallows the click, so a primitive Trigger wrapping a contained Button never opens (unfilled children like IconButton happen to work). Use the primitive's `asChild` instead, which needs the child component to spread `HostProps` (`../src/ui/gpuix.ts`) onto its root, as Button and IconButton do.

## Images and files

- `<img src>` accepts `data:` URLs with base64 PNG and JPEG, so images stored as blobs can be shown without temp files. See `src/images/StoredImage.tsx`, which caches the encoded URL per image id.
- `overflow: "hidden"` clips children to the parent's rectangle only; the parent's `borderRadius` is not part of the clip (GPUI content masks are rectangular). A round image needs `borderRadius` on the `<img>` itself.
- `<img objectFit="cover">` always centers and there is no object-position. A top-aligned crop works with a rectangular clipping parent and an explicitly sized `objectFit="fill"` image (see `src/images/StoredImage.tsx`), but only for rectangular shapes; a round one would need the pixels cropped beforehand.
- Downscaled images look poor: textures are sampled bilinearly without mipmaps, so a large photo drawn at avatar size aliases. Not fixable from the app side except by storing a pre-downscaled thumbnail (needs an image decoder, none in the project yet). Left as is for now.
- `<svg source>` accepts generated markup too, e.g. a stroked arc path for a progress ring (`src/ui/CircularProgress.tsx`); two colors take two absolutely positioned svgs stacked in a relative div.
- `<svg source>` is rendered as a monochrome mask tinted with the text color, like an icon. Embedded `<image>` elements and fills come out as flat color, so it cannot show raster images.
- There is no file picker or drag and drop. `src/images/pickImage.ts` runs a WinForms `OpenFileDialog` through PowerShell, owned by our window via the process's `MainWindowHandle` so it behaves like a native modal dialog.

## Hot reload

- `bun --hot` re-evaluates the whole module graph, React included, and gpuix remounts a fresh tree. Anything kept on `globalThis` across reloads must therefore not hold React hooks or components: wouter's `memoryLocation()` closes over the old React copy's `useSyncExternalStore`, and keeping it made every render after a reload fail with "Invalid hook call". Use `recreateOnReload` in `src/keepAcrossReloads.ts` to rebuild such values from the previous one's state. Plain data holders like the database and `Llm` are fine to keep.

## Types and fonts

- The native theme type (`GpuixTheme`) is not exported. Derive it via `JSX.IntrinsicElements["input"]["theme"]` from `@gpuix/react/jsx-runtime` (see `toNativeTheme` in `src/ui/theme/theme.ts`).
- Only system fonts are available; there is no way to bundle a font file. An unknown family name silently falls back and drops all font weights. DirectWrite exposes Segoe UI Variable as separate families, so use "Segoe UI Variable Text", not "Segoe UI Variable".
