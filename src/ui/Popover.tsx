import {cloneElement, type ReactElement, type ReactNode, useRef, useState} from "react";

import {Paper} from "./Paper.tsx";
import type {HostProps} from "./gpuix.ts";
import {useTheme} from "./theme/ThemeProvider.tsx";
import type {Sx} from "./theme/sx.ts";

export type PopoverProps = {
    /** The element that toggles the popover when clicked, e.g. an IconButton. It must pass HostProps through to its root. */
    trigger: ReactElement<HostProps & {onClick?: () => void}>;
    children: ReactNode;
    side?: "top" | "bottom" | "left" | "right";
    /** Which edge of the trigger the popover lines up with; "end" right-aligns a popover below its trigger. */
    align?: "start" | "center" | "end";
    /** Applied to the Paper holding the content. */
    style?: Sx;
    testId?: string;
};

/**
 * A small panel of free-form content floating next to its trigger, for details that do not warrant a dialog. Closes on a
 * click outside or on the trigger again. Built directly on gpuix's anchored layer since it has no popover primitive.
 */
export const Popover = ({trigger, children, side = "bottom", align = "start", style, testId}: PopoverProps) => {
    const theme = useTheme();
    const [open, setOpen] = useState(false);
    // A press on the trigger while open both fires the outside handler (closing) and the trigger's click (which would
    // reopen), so the click is told to stand down, the same way the gpuix select primitive does it.
    const pressedWhileOpen = useRef(false);
    const dismissedByOutsidePress = useRef(false);

    const toggle = () => {
        if (dismissedByOutsidePress.current) {
            dismissedByOutsidePress.current = false;
            return;
        }
        if (pressedWhileOpen.current) {
            pressedWhileOpen.current = false;
            setOpen(false);
            return;
        }
        setOpen(true);
    };

    return (
        <div style={{display: "flex", position: "relative", alignItems: "start"}}>
            {cloneElement(trigger, {
                onMouseDown: event => {
                    trigger.props.onMouseDown?.(event);
                    pressedWhileOpen.current = open;
                },
                onClick: () => {
                    trigger.props.onClick?.();
                    toggle();
                }
            })}
            {open && (
                // Deferred so it paints above everything else; a deferred layer fills its bounds opaquely, which the
                // opaque Paper covers anyway.
                <anchored
                    side={side}
                    align={align}
                    gap={theme.spacing(0.5)}
                    fit="snap"
                    snapMargin={8}
                    deferred
                    priority={1}
                    occlude
                >
                    <Paper
                        testId={testId}
                        onMouseDownOutside={() => {
                            dismissedByOutsidePress.current = true;
                            queueMicrotask(() => {
                                dismissedByOutsidePress.current = false;
                            });
                            setOpen(false);
                        }}
                        style={{p: 2, ...style}}
                    >
                        {children}
                    </Paper>
                </anchored>
            )}
        </div>
    );
};
