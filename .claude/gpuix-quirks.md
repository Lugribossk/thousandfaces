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

## Scrolling

- No scrollbar is painted for `overflow: scroll`, and there is no content-height API. `src/ui/ScrollArea.tsx` adds edge fades and a thumb.
- The native renderer has `getElementBounds(id)` at runtime even though `NativeRenderer` does not declare it (the automation client calls it). Bounds are current right after a commit, so content height minus viewport height measures the scrollable range without touching the scroll position.
- `renderer.scrollTo(id, 0, -1e7)` clamps and `getScrollOffset` returns the clamped value synchronously, so scroll-to-end-and-back also measures the max offset, but the jump gets painted whenever a frame is already in flight, e.g. mounting from a click or inside `onScroll`. Prefer the bounds.
- `getScrollOffset` is already fresh inside `onScroll`.
- Wheel delta sign follows the pointer: negative deltaY scrolls down. Automation `locator.wheel(0, -200)` scrolls down.
- Only one element may scroll in a hierarchy; nested scrollers steal each other's wheel.

## Events and testing

- `onFocus`/`onBlur` on inputs work in the real window but never fire in the headless test renderer or through automation (click, fill, autoFocus), so focus styling cannot be unit tested. Tooltip `hover()` does work headlessly.
- `autoFocus` focuses the input without firing `onFocus`, also in the real window. `../src/ui/form/TextField.tsx` initializes its focused state from `autoFocus` to compensate.
- A window rendered with `show: false` never paints, so automation screenshots and element queries time out ("waiting for the automation bounds query"). Keep the window shown and use `focus: false` to stay in the background.
- Automation `click()` on a live window (`launch()`) kills the GPUI UI thread ("The GPUI UI thread stopped during the GPUI UI command"). Screenshots without clicks work. Use headless `createTestRoot` tests for interaction.
- Live-window keystrokes do work: `app.call("keystrokes", {keys: "g"})` reaches the render() `onKeyDown` option and React state updates made from it (like navigating) do not crash. The automation protocol has no evaluate/custom method, so keys are the only live input channel besides launching with `--path`.
- `onMouseEnter`/`onMouseLeave` behave like DOM `mouseover`/`mouseout`, not `mouseenter`/`mouseleave`: a parent gets a leave when the pointer moves onto a child that has its own mouse handlers (the child's enter fires first), and gets no leave at all when the pointer exits from inside such a child. Children without handlers are transparent in the headless renderer, but in the live window `<text>` and padding areas behave differently again. Tracking "is the pointer anywhere in this region" with JS handlers was tried for message controls and abandoned as unreliable; use the native `hover` style key (hit-tested on bounds, children included) on the element itself instead, e.g. dimmed controls that turn opaque on hover.
- `motion.div` takes no `testId`; wrap it in a plain div when a test needs to find it.
- Clicks do not bubble past a filled element: a child with a `backgroundColor` swallows the click, so a primitive Trigger wrapping a contained Button never opens (unfilled children like IconButton happen to work). Use the primitive's `asChild` instead, which needs the child component to spread `HostProps` (`../src/ui/gpuix.ts`) onto its root, as Button and IconButton do.

## Images and files

- `<img src>` accepts `data:` URLs with base64 PNG and JPEG, so images stored as blobs can be shown without temp files. See `src/images/StoredImage.tsx`, which caches the encoded URL per image id.
- `overflow: "hidden"` clips children to the parent's rectangle only; the parent's `borderRadius` is not part of the clip (GPUI content masks are rectangular). A round image needs `borderRadius` on the `<img>` itself.
- `<img objectFit="cover">` always centers and there is no object-position. A top-aligned crop works with a rectangular clipping parent and an explicitly sized `objectFit="fill"` image (see `src/images/StoredImage.tsx`), but only for rectangular shapes; a round one would need the pixels cropped beforehand.
- Downscaled images look poor: textures are sampled bilinearly without mipmaps, so a large photo drawn at avatar size aliases. Not fixable from the app side except by storing a pre-downscaled thumbnail (needs an image decoder, none in the project yet). Left as is for now.
- `<svg source>` is rendered as a monochrome mask tinted with the text color, like an icon. Embedded `<image>` elements and fills come out as flat color, so it cannot show raster images.
- There is no file picker or drag and drop. `src/images/pickImage.ts` runs a WinForms `OpenFileDialog` through PowerShell, owned by our window via the process's `MainWindowHandle` so it behaves like a native modal dialog.

## Hot reload

- `bun --hot` re-evaluates the whole module graph, React included, and gpuix remounts a fresh tree. Anything kept on `globalThis` across reloads must therefore not hold React hooks or components: wouter's `memoryLocation()` closes over the old React copy's `useSyncExternalStore`, and keeping it made every render after a reload fail with "Invalid hook call". Use `recreateOnReload` in `src/keepAcrossReloads.ts` to rebuild such values from the previous one's state. Plain data holders like the database and `Llm` are fine to keep.

## Types and fonts

- The native theme type (`GpuixTheme`) is not exported. Derive it via `JSX.IntrinsicElements["input"]["theme"]` from `@gpuix/react/jsx-runtime` (see `toNativeTheme` in `src/ui/theme/theme.ts`).
- Only system fonts are available; there is no way to bundle a font file. An unknown family name silently falls back and drops all font weights. DirectWrite exposes Segoe UI Variable as separate families, so use "Segoe UI Variable Text", not "Segoe UI Variable".
