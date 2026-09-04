import {type PublicInstance, useGpuixRequired} from "@gpuix/react";
import {Children, type ReactNode, type Ref, useEffect, useRef, useState} from "react";

import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";
import {alpha} from "./theme/theme.ts";

export type VirtualListProps = {
    /** Each child becomes one row. Rows may have any height and must not scroll themselves. */
    children: ReactNode;
    /** The native list, whose id the renderer's scrollToItem and getListScrollTop take. */
    ref?: Ref<PublicInstance>;
    /** Pixels of rows built beyond the viewport, trading frame time for smoother scrolling. */
    overdraw?: number;
    /** Gap between the rows in spacing units. */
    spacing?: number;
    /** Padding around all the rows in spacing units. Goes on the rows, since the list itself ignores padding. */
    padding?: number;
    /** Where the list starts out. Bottom is for chat-style content. */
    alignment?: "top" | "bottom";
    /** Keep showing the end as rows are appended, until the user scrolls away from it. */
    followTail?: boolean;
    /** Height guess for rows not measured yet, which only affects the scroll position estimate. */
    estimatedItemHeight?: number;
    /** The color behind the content, which the edge fades blend into. Defaults to the window background. */
    fadeColor?: string;
    /** Applied to every row, e.g. a maxWidth to keep forms readable while the list itself stays full width. */
    rowStyle?: Sx;
    style?: Sx;
    testId?: string;
};

type RendererWithBounds = {
    getElementBounds?: (elementId: number) => number[] | null;
    getListScrollTop?: (elementId: number) => number[] | null;
};

/** Tall, with a solid band at the edge, so the cut-off content is clearly hidden rather than merely dimmed. */
const fadeHeight = 96;
const solidHeight = 20;

/**
 * The scroller for anything that can get long. gpuix builds, lays out and paints every mounted element on every frame,
 * so a plain scrolling div gets slower with each row it holds; the native virtual list only builds the rows near the
 * viewport. Only one element may scroll in a hierarchy, so do not nest this or other scrollers.
 *
 * The list paints no scrollbar. Instead the content fades out at an edge with more rows behind it, known from the list's
 * scroll anchor for the top and from where the last row sits relative to the viewport for the bottom.
 */
export const VirtualList = ({
    children,
    ref,
    overdraw,
    spacing = 0,
    padding = 0,
    alignment,
    followTail,
    estimatedItemHeight = 80,
    fadeColor,
    rowStyle,
    style,
    testId
}: VirtualListProps) => {
    const theme = useTheme();
    const renderer = useGpuixRequired() as RendererWithBounds;
    const rows = Children.toArray(children);
    const listRef = useRef<PublicInstance>(null);
    const viewportRef = useRef<PublicInstance>(null);
    const lastRowRef = useRef<PublicInstance>(null);
    const [edges, setEdges] = useState({above: false, below: false});

    // Both the caller and the measuring below need the native list.
    const setListRef = (instance: PublicInstance | null) => {
        listRef.current = instance;
        if (typeof ref === "function") {
            ref(instance);
        } else if (ref) {
            ref.current = instance;
        }
    };

    const measure = () => {
        // Bounds are not on the renderer type but the native renderer has them, see gpuix-quirks.md.
        const bounds = (instance: PublicInstance | null) =>
            instance === null ? null : renderer.getElementBounds?.(instance.id);
        let above = false;
        let below = false;
        const anchor = listRef.current === null ? null : renderer.getListScrollTop?.(listRef.current.id);
        const viewport = bounds(viewportRef.current);
        if (anchor && viewport && rows.length > 0) {
            // The anchor is the row at the top of the viewport and how far into it the top is: exact, and zero for a
            // list that does not scroll. An index equal to the row count is gpui's marker for being at the very end.
            const [anchorIndex, offsetInAnchor] = anchor as [number, number, number];
            above = anchorIndex > 0 || offsetInAnchor > 0;
            const [, top, , height] = viewport as [number, number, number, number];
            const last = bounds(lastRowRef.current);
            // A last row the list has not built is off screen. It also has no bounds for a frame after it mounts, which
            // the delayed measure below corrects.
            below = anchorIndex < rows.length && (!last || last[1]! + last[3]! > top + height + 1);
        }
        // Keeps the state object when nothing changed, since this runs after every render and would otherwise loop.
        setEdges(current => (current.above === above && current.below === below ? current : {above, below}));
    };

    // After every commit, since rows may have been added or resized, and once more when the new layout has landed.
    useEffect(() => {
        measure();
        const timer = setTimeout(measure, 50);
        return () => clearTimeout(timer);
    });

    const color = fadeColor ?? theme.palette.background.default;
    // A solid band at the edge and a gradient towards the content, as two parts since a gradient takes only two stops.
    const fade = (edge: "top" | "bottom") => (
        <div
            testId={testId && `${testId}-fade-${edge}`}
            style={{
                position: "absolute",
                left: 0,
                right: 0,
                [edge]: 0,
                height: fadeHeight,
                display: "flex",
                flexDirection: edge === "top" ? "column" : "column-reverse",
                pointerEvents: "none"
            }}
        >
            <div style={{height: solidHeight, backgroundColor: color}} />
            <div
                style={{
                    flexGrow: 1,
                    background: {
                        type: "linear-gradient",
                        angle: edge === "top" ? 180 : 0,
                        stops: [
                            {color, position: 0},
                            {color: alpha(color, 0), position: 1}
                        ]
                    }
                }}
            />
        </div>
    );

    return (
        // The list itself takes no testId, so the locator goes on a wrapper, which also positions the fades.
        <div
            ref={viewportRef}
            testId={testId}
            style={{display: "flex", flexDirection: "column", position: "relative", flexGrow: 1, minHeight: 0}}
        >
            <virtual-list
                ref={setListRef}
                overdraw={overdraw}
                alignment={alignment}
                followTail={followTail}
                estimatedItemHeight={estimatedItemHeight}
                onVisibleRange={measure}
                style={resolveSx(theme, {
                    display: "flex",
                    flexDirection: "column",
                    flexGrow: 1,
                    minHeight: 0,
                    ...style
                })}
            >
                {rows.map((row, index) => (
                    // Each direct child is a row, so gap and padding are padding on the rows rather than on the list.
                    <div
                        key={
                            typeof row === "object" && row !== null && "key" in row && row.key !== null
                                ? row.key
                                : index
                        }
                        ref={index === rows.length - 1 ? lastRowRef : undefined}
                        style={resolveSx(theme, {
                            display: "flex",
                            flexDirection: "column",
                            flexShrink: 0,
                            // Rows size to their content unless told otherwise, so text would never wrap or clip.
                            width: "100%",
                            px: padding,
                            pt: index === 0 ? padding : 0,
                            pb: index === rows.length - 1 ? padding : spacing,
                            ...rowStyle
                        })}
                    >
                        {row}
                    </div>
                ))}
            </virtual-list>
            {edges.above && fade("top")}
            {edges.below && fade("bottom")}
        </div>
    );
};
