# gpuix quirks

Non-obvious gpuix behaviors verified by measurement or probing, last checked against 0.7.0. Check here before fighting the framework.

## Layout

- `<text>` in a flex **row** never wraps: its min-content is the full unwrapped line, so flexShrink/flexBasis/width on the wrapper are all floored. Wrap text in a `flexDirection: "column"` div with `minWidth: 0` so the cross-axis stretch gives it a definite width (see `src/ui/Alert.tsx`).
- `position: "fixed"` lays out like `"absolute"`, relative to the parent, not the window. There is no portal API, hence the DialogProvider host pattern in `src/ui/Dialog.tsx`.
- Borders add to auto-sized element height (1px border = 2px taller). Button's outlined variant subtracts the border width from its padding so all variants match.
- `getElementBounds` and automation `bounds()` report the box *inside* the border. To measure an element's exterior size, wrap it in a snug div and measure that.
- The render root keeps only ONE child: two siblings at the root silently drop all but the last. Anything rendering extra top-level nodes must wrap everything in a single full-size div.
- Debug layout with a scratch vitest using `createTestRoot` + `renderer.flush()` + `getElementBounds`; it runs the real GPUI layout headlessly. Create a fresh root per case, a reused root gives stale bounds.

## Scrolling

- No scrollbar is painted for `overflow: scroll`, and there is no content-height API. `src/ui/ScrollArea.tsx` adds edge fades and a thumb.
- `renderer.scrollTo(id, 0, -1e7)` clamps and `getScrollOffset` returns the clamped value synchronously, so scroll-to-end-and-back measures the max offset. This is only invisible right after a React commit (in an effect). From the `onScroll` handler it flashes the far end of the page because a frame is already in flight.
- `getScrollOffset` is already fresh inside `onScroll`.
- Wheel delta sign follows the pointer: negative deltaY scrolls down. Automation `locator.wheel(0, -200)` scrolls down.
- Only one element may scroll in a hierarchy; nested scrollers steal each other's wheel.

## Events and testing

- `onFocus`/`onBlur` on inputs work in the real window but never fire in the headless test renderer or through automation (click, fill, autoFocus), so focus styling cannot be unit tested. Tooltip `hover()` does work headlessly.
- `autoFocus` focuses the input without firing `onFocus`, also in the real window. `src/ui/TextField.tsx` initializes its focused state from `autoFocus` to compensate.
- A window rendered with `show: false` never paints, so automation screenshots and element queries time out ("waiting for the automation bounds query"). Keep the window shown and use `focus: false` to stay in the background.
- Automation `click()` on a live window (`launch()`) kills the GPUI UI thread ("The GPUI UI thread stopped during the GPUI UI command"). Screenshots without clicks work. Use headless `createTestRoot` tests for interaction.
- Live-window keystrokes do work: `app.call("keystrokes", {keys: "g"})` reaches the render() `onKeyDown` option and React state updates made from it (like navigating) do not crash. The automation protocol has no evaluate/custom method, so keys are the only live input channel besides launching with `--path`.
- `motion.div` takes no `testId`; wrap it in a plain div when a test needs to find it.
- Clicks do not bubble past a filled element: a child with a `backgroundColor` swallows the click, so a primitive Trigger wrapping a contained Button never opens (unfilled children like IconButton happen to work). Use the primitive's `asChild` instead, which needs the child component to spread `HostProps` (`../src/ui/gpuix.ts`) onto its root, as Button and IconButton do.

## Types and fonts

- The native theme type (`GpuixTheme`) is not exported. Derive it via `JSX.IntrinsicElements["input"]["theme"]` from `@gpuix/react/jsx-runtime` (see `toNativeTheme` in `src/ui/theme/theme.ts`).
- Only system fonts are available; there is no way to bundle a font file. An unknown family name silently falls back and drops all font weights. DirectWrite exposes Segoe UI Variable as separate families, so use "Segoe UI Variable Text", not "Segoe UI Variable".
