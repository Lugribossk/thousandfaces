import {useWindowSize} from "@gpuix/react";
import {createContext, Fragment, type ReactNode, useContext, useEffect, useId, useMemo, useState} from "react";

import {Paper} from "./Paper.tsx";
import {Typography} from "./Typography.tsx";
import {IconButton} from "./button/IconButton.tsx";
import {XIcon} from "./icons/Icons.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";
import {alpha} from "./theme/theme.ts";

type DialogHost = {
    set: (id: string, node: ReactNode) => void;
    remove: (id: string) => void;
};

const DialogHostContext = createContext<DialogHost | null>(null);

/**
 * Place this at the root of the app so Dialogs are positioned correctly.
 */
export const DialogProvider = ({children}: {children: ReactNode}) => {
    const [dialogs, setDialogs] = useState<ReadonlyMap<string, ReactNode>>(new Map());
    const host = useMemo<DialogHost>(
        () => ({
            set: (id, node) => setDialogs(previous => new Map(previous).set(id, node)),
            remove: id =>
                setDialogs(previous => {
                    const next = new Map(previous);
                    next.delete(id);
                    return next;
                })
        }),
        []
    );

    return (
        <DialogHostContext.Provider value={host}>
            {/* One wrapper element: the gpuix root only keeps a single child, so rendering the
                dialogs as siblings of the app at the root would replace it entirely. */}
            <div style={{display: "flex", flexDirection: "column", width: "100%", height: "100%"}}>
                {children}
                {/* After children so dialogs paint on top of the page. */}
                {[...dialogs].map(([id, node]) => (
                    <Fragment key={id}>{node}</Fragment>
                ))}
            </div>
        </DialogHostContext.Provider>
    );
};

export type DialogProps = {
    title: string;
    onClose: () => void;
    children: ReactNode;
    /** Keep the dialog open when the backdrop is clicked, for dialogs with edits that would be lost. */
    disableBackdropClose?: boolean;
    style?: Sx;
    testId?: string;
};

export const Dialog = ({title, onClose, children, disableBackdropClose = false, style, testId}: DialogProps) => {
    const theme = useTheme();
    const windowSize = useWindowSize();
    const host = useContext(DialogHostContext);
    const id = useId();

    const dialog = (
        // Not an <anchored> overlay: a deferred layer paints an opaque #1A1A1A fill across its
        // entire bounds (hiding the page behind the backdrop), and mounting a non-deferred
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
                // A translucent backdrop over the page like Mui's Backdrop, which is not themed either.
                backgroundColor: alpha(theme.palette.common.black, 0.75),
                // Swallow the wheel so scrollers behind the dialog do not scroll.
                pointerEvents: "auto"
            }}
        >
            <Paper
                testId={testId}
                onMouseDownOutside={disableBackdropClose ? undefined : onClose}
                style={{
                    minWidth: 320,
                    maxWidth: windowSize.width - theme.spacing(6),
                    maxHeight: windowSize.height - theme.spacing(6),
                    ...style
                }}
            >
                <div
                    style={resolveSx(theme, {
                        display: "flex",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 1,
                        pt: 2,
                        px: 2,
                        pb: 1
                    })}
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

    // Re-register on every render so the host always shows the latest content.
    useEffect(() => {
        host?.set(id, dialog);
    });
    useEffect(() => {
        return host ? () => host.remove(id) : undefined;
    }, [host, id]);

    return host ? null : dialog;
};

type SectionProps = {
    children: ReactNode;
    style?: Sx;
    testId?: string;
};

export type DialogContentProps = SectionProps;

/**
 * The body of a Dialog. Scrolls when the content is taller than the window allows, so the actions stay reachable.
 * Dialogs hold little, so a plain scrolling div does; anything long belongs on a page with a VirtualList.
 */
export const DialogContent = ({children, style, testId}: DialogContentProps) => {
    const theme = useTheme();

    return (
        <div style={{display: "flex", flexDirection: "column", flexGrow: 0, minHeight: 0, overflowY: "scroll"}}>
            <div
                testId={testId}
                style={resolveSx(theme, {
                    display: "flex",
                    flexDirection: "column",
                    flexShrink: 0,
                    pt: 1,
                    px: 2,
                    pb: 2,
                    ...style
                })}
            >
                {children}
            </div>
        </div>
    );
};

export type DialogActionsProps = SectionProps;

export const DialogActions = ({children, style, testId}: DialogActionsProps) => {
    const theme = useTheme();

    return (
        <div
            testId={testId}
            style={resolveSx(theme, {
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "flex-end",
                gap: 1,
                p: 1,
                ...style
            })}
        >
            {children}
        </div>
    );
};
