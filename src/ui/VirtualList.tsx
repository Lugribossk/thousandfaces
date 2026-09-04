import type {PublicInstance} from "@gpuix/react";
import {Children, type ReactNode, type Ref} from "react";

import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";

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
    style?: Sx;
    testId?: string;
};

/**
 * The scroller for anything that can get long. gpuix builds, lays out and paints every mounted element on every frame,
 * so a plain scrolling div gets slower with each row it holds; the native virtual list only builds the rows near the
 * viewport. Only one element may scroll in a hierarchy, so do not nest this or other scrollers.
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
    style,
    testId
}: VirtualListProps) => {
    const theme = useTheme();
    const rows = Children.toArray(children);

    return (
        // The list itself takes no testId, so the locator goes on a wrapper.
        <div testId={testId} style={{display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0}}>
            <virtual-list
                ref={ref}
                overdraw={overdraw}
                alignment={alignment}
                followTail={followTail}
                estimatedItemHeight={estimatedItemHeight}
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
                        style={resolveSx(theme, {
                            display: "flex",
                            flexDirection: "column",
                            flexShrink: 0,
                            // Rows size to their content unless told otherwise, so text would never wrap or clip.
                            width: "100%",
                            px: padding,
                            pt: index === 0 ? padding : 0,
                            pb: index === rows.length - 1 ? padding : spacing
                        })}
                    >
                        {row}
                    </div>
                ))}
            </virtual-list>
        </div>
    );
};
