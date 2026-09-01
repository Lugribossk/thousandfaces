import {type StyleDesc, useWindowSize} from "@gpuix/react";
import type {ReactNode} from "react";

import {IconButton} from "./IconButton.tsx";
import {Paper} from "./Paper.tsx";
import {Typography} from "./Typography.tsx";
import {XIcon} from "./icons/Icons.tsx";
import {useTheme} from "./theme.ts";

export type DialogProps = {
    title: string;
    /** Called by the close button and by clicking the backdrop. */
    onClose: () => void;
    /** The dialog body, composed of DialogContent/DialogActions. */
    children: ReactNode;
    /** Extra styles merged on top of the dialog panel's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. */
    testId?: string;
};

/** A modal dialog. There is no open prop: render it to show it. */
export const Dialog = ({title, onClose, children, style, testId}: DialogProps) => {
    const theme = useTheme();
    const windowSize = useWindowSize();

    return (
        // Not an <anchored> overlay: a deferred layer paints an opaque #1A1A1A fill across its
        // entire bounds (hiding the page behind the backdrop wash), and mounting a non-deferred
        // one from a click's commit panics native gpuix ("cannot update GpuixView while it is
        // already being updated"). A fixed div paints in the main pass where alpha blends, at
        // the cost that it must be rendered late in the tree and below any virtual-list.
        <div
            style={{
                position: "fixed",
                top: 0,
                left: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: windowSize.width,
                height: windowSize.height,
                backgroundColor: theme.colors.backdrop,
                // Swallow the wheel so scrollers behind the dialog do not scroll.
                pointerEvents: "auto"
            }}
        >
            <Paper
                testId={testId}
                onMouseDownOutside={onClose}
                style={{
                    minWidth: 320,
                    maxWidth: windowSize.width - theme.spacing(6),
                    maxHeight: windowSize.height - theme.spacing(6),
                    ...style
                }}
            >
                <div
                    style={{
                        display: "flex",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: theme.spacing(1),
                        ...theme.padding(2, 2, 1)
                    }}
                >
                    <Typography variant="h3" style={{flexGrow: 1}}>
                        {title}
                    </Typography>
                    <IconButton onClick={onClose} testId="dialog-close">
                        <XIcon />
                    </IconButton>
                </div>
                {children}
            </Paper>
        </div>
    );
};

type SectionProps = {
    children: ReactNode;
    /** Extra styles merged on top of the section's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. */
    testId?: string;
};

export type DialogContentProps = SectionProps;

export const DialogContent = ({children, style, testId}: DialogContentProps) => {
    const theme = useTheme();

    return (
        <div testId={testId} style={{display: "flex", flexDirection: "column", ...theme.padding(1, 2, 2), ...style}}>
            {children}
        </div>
    );
};

export type DialogActionsProps = SectionProps;

export const DialogActions = ({children, style, testId}: DialogActionsProps) => {
    const theme = useTheme();

    return (
        <div
            testId={testId}
            style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "flex-end",
                gap: theme.spacing(1),
                ...theme.padding(1),
                ...style
            }}
        >
            {children}
        </div>
    );
};
