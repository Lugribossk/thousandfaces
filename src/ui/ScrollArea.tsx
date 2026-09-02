import {motion, type PublicInstance, type StyleDesc, useGpuixRequired, useWindowSize} from "@gpuix/react";
import {type ReactNode, useEffect, useRef, useState} from "react";

import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";
import {alpha} from "./theme/theme.ts";

export type ScrollAreaProps = {
    children: ReactNode;
    /** The color behind the content, which the edge fades blend into. Defaults to the window background. */
    fadeColor?: string;
    style?: Sx;
    testId?: string;
};

const fadeHeight = 24;
const thumbWidth = 6;
const thumbInset = 2;
/** How long after the last wheel event the thumb stays visible. */
const thumbIdleMs = 800;

/**
 * A vertical scroller that shows where it can scroll, since gpuix paints no scrollbar:
 * the content fades out at an edge with more content behind it, and a thumb at the right edge shows the position while scrolling.
 *
 * Only one element may scroll in a hierarchy in gpuix, so do not nest this or other scrollers.
 */
export const ScrollArea = ({children, fadeColor, style, testId}: ScrollAreaProps) => {
    const theme = useTheme();
    const renderer = useGpuixRequired();
    const windowSize = useWindowSize();
    const ref = useRef<PublicInstance>(null);
    // Both in positive pixels, unlike the native offset which is negative going down.
    const [offset, setOffset] = useState(0);
    const [maxOffset, setMaxOffset] = useState(0);
    const [thumbVisible, setThumbVisible] = useState(true);
    const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

    const readOffset = (id: number) => -(renderer.getScrollOffset?.(id)?.[1] ?? 0);

    /**
     * There is no API for the content height, but scrollTo clamps: scrolling to the end, reading the offset and scrolling
     * back gives the maximum. Right after a React commit both land in the same frame so nothing shows, but during a wheel
     * gesture a frame is already in flight and the jump gets painted, so this must not run from the scroll handler.
     */
    const measure = () => {
        const id = ref.current?.id;
        if (id === undefined) {
            return;
        }
        const current = readOffset(id);
        renderer.scrollTo?.(id, 0, -1e7);
        const max = readOffset(id);
        renderer.scrollTo?.(id, 0, -current);
        setMaxOffset(max);
        setOffset(Math.min(current, max));
    };

    // Re-measure whenever the content or the viewport may have changed size.
    useEffect(measure, [children, windowSize.width, windowSize.height]);

    // Show the thumb briefly on mount as a hint, then whenever scrolling.
    useEffect(() => {
        idleTimer.current = setTimeout(() => setThumbVisible(false), thumbIdleMs);
        return () => clearTimeout(idleTimer.current);
    }, []);

    const onScroll = (event: {deltaY?: number}) => {
        const id = ref.current?.id;
        if (id !== undefined) {
            const current = readOffset(id);
            // A downward wheel (negative delta, like a swipe) that did not move means the end was
            // reached, which also catches content that grew since the last measurement.
            const scrolledDown = (event.deltaY ?? 0) < 0;
            setMaxOffset(max => (current > max || (scrolledDown && current === offset) ? current : max));
            setOffset(current);
        }
        setThumbVisible(true);
        clearTimeout(idleTimer.current);
        idleTimer.current = setTimeout(() => setThumbVisible(false), thumbIdleMs);
    };

    const color = fadeColor ?? theme.palette.background.default;
    const fade = (edge: "top" | "bottom"): StyleDesc => ({
        position: "absolute",
        left: 0,
        right: 0,
        [edge]: 0,
        height: fadeHeight,
        pointerEvents: "none",
        background: {
            type: "linear-gradient",
            // Solid at the edge, transparent towards the content.
            angle: edge === "top" ? 180 : 0,
            stops: [
                {color, position: 0},
                {color: alpha(color, 0), position: 1}
            ]
        }
    });

    return (
        <div
            testId={testId}
            style={resolveSx(theme, {
                display: "flex",
                flexDirection: "column",
                position: "relative",
                flexGrow: 1,
                minHeight: 0,
                ...style
            })}
        >
            <div
                ref={ref}
                onScroll={onScroll}
                style={{display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "scroll"}}
            >
                {children}
            </div>
            {offset > 0 && <div testId={testId && `${testId}-fade-top`} style={fade("top")} />}
            {offset < maxOffset && <div testId={testId && `${testId}-fade-bottom`} style={fade("bottom")} />}
            {maxOffset > 0 && (
                // A track with the thumb positioned by flex weights, since the viewport height in pixels is not known
                // and the thumb is a fixed fraction of the track.
                <div
                    style={{
                        position: "absolute",
                        top: thumbInset,
                        bottom: thumbInset,
                        right: thumbInset,
                        width: thumbWidth,
                        display: "flex",
                        flexDirection: "column",
                        pointerEvents: "none"
                    }}
                >
                    <div style={{flexGrow: offset}} />
                    {/* motion.div takes no testId, so a plain div sizes the thumb and the motion fills it. */}
                    <div
                        testId={testId && `${testId}-thumb`}
                        style={{display: "flex", flexDirection: "column", height: "25%", minHeight: 24, flexShrink: 0}}
                    >
                        <motion.div
                            initial={{opacity: 1}}
                            animate={{opacity: thumbVisible ? 1 : 0}}
                            transition={{duration: 0.2}}
                            style={{
                                flexGrow: 1,
                                borderRadius: thumbWidth / 2,
                                backgroundColor: alpha(theme.palette.text.primary, 0.35)
                            }}
                        />
                    </div>
                    <div style={{flexGrow: maxOffset - offset}} />
                </div>
            )}
        </div>
    );
};
