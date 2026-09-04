import type {FunctionComponent, ReactNode} from "react";

import {Paper} from "./Paper.tsx";
import {Typography} from "./Typography.tsx";
import {IconButton} from "./button/IconButton.tsx";
import {CircleAlertIcon, CircleCheckIcon, InfoIcon, TriangleAlertIcon, XIcon} from "./icons/Icons.tsx";
import type {IconProps} from "./icons/createIcon.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";
import type {Sx} from "./theme/sx.ts";
import {alpha, type Severity} from "./theme/theme.ts";

const icons: Record<Severity, FunctionComponent<IconProps>> = {
    success: CircleCheckIcon,
    info: InfoIcon,
    warning: TriangleAlertIcon,
    error: CircleAlertIcon
};

export type AlertProps = {
    /** A string renders as severity-colored body Typography; pass a node to take over. */
    children: ReactNode;
    severity?: Severity;
    onClose?: () => void;
    style?: Sx;
    testId?: string;
};

export const Alert = ({children, severity = "info", onClose, style, testId}: AlertProps) => {
    const theme = useTheme();
    const color = theme.palette[severity].main;
    const Icon = icons[severity];

    return (
        <Paper
            testId={testId}
            style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 1,
                py: 1,
                px: 2,
                // Tinted surface and border, like Mui's standard variant.
                backgroundColor: alpha(color, 0.12),
                borderColor: alpha(color, 0.35),
                ...style
            }}
        >
            <Icon color={color} size={18} />
            {/* A column so the text stretches to a definite width and wraps; minWidth 0 lets it shrink below the unwrapped line. */}
            {/* Selectable so an error message can be copied. */}
            <div style={{display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, userSelect: "text"}}>
                {typeof children === "string" ? <Typography color={color}>{children}</Typography> : children}
            </div>
            {onClose && (
                <IconButton onClick={onClose} testId="alert-close">
                    <XIcon color={color} />
                </IconButton>
            )}
        </Paper>
    );
};
