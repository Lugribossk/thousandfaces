import * as TooltipPrimitive from "@gpuix/react/tooltip";
import type {ReactElement, ReactNode} from "react";

import {Typography} from "./Typography.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx} from "./theme/sx.ts";

export type TooltipProps = {
    title: string;
    /** The element the tooltip describes. It must pass HostProps through to its root, like IconButton. */
    children: ReactElement;
    side?: "top" | "bottom" | "left" | "right";
    testId?: string;
};

/**
 * Shows a short text while hovering its child. Needs a TooltipProvider at the root of the app,
 * which holds the shared hover delay.
 */
export const Tooltip = ({title, children, side = "bottom", testId}: TooltipProps) => {
    const theme = useTheme();

    return (
        <TooltipPrimitive.Root>
            <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
            <TooltipPrimitive.Content
                side={side}
                sideOffset={theme.spacing(0.5)}
                testId={testId}
                style={resolveSx(theme, {
                    py: 0.5,
                    px: 1,
                    bgcolor: "text.primary",
                    borderRadius: theme.shape.borderRadius
                })}
            >
                <Typography variant="caption" color={theme.palette.background.default}>
                    {title}
                </Typography>
            </TooltipPrimitive.Content>
        </TooltipPrimitive.Root>
    );
};

/** Place this at the root of the app so Tooltips share one hover delay. */
export const TooltipProvider = ({children}: {children: ReactNode}) => (
    <TooltipPrimitive.Provider delayDuration={500}>{children}</TooltipPrimitive.Provider>
);
