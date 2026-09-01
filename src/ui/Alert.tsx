import type {StyleDesc} from "@gpuix/react";
import type {FunctionComponent, ReactNode} from "react";

import {IconButton} from "./IconButton.tsx";
import {Paper} from "./Paper.tsx";
import {Typography} from "./Typography.tsx";
import {CircleAlertIcon, CircleCheckIcon, InfoIcon, TriangleAlertIcon, XIcon} from "./icons/Icons.tsx";
import type {IconProps} from "./icons/createIcon.tsx";
import {type Severity, useTheme} from "./theme.ts";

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
    /** Shows a close button that calls this. */
    onClose?: () => void;
    /** Extra styles merged on top of the alert's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. */
    testId?: string;
};

export const Alert = ({children, severity = "info", onClose, style, testId}: AlertProps) => {
    const theme = useTheme();
    const colors = theme.severity[severity];
    const Icon = icons[severity];

    return (
        <Paper
            testId={testId}
            style={{
                flexDirection: "row",
                alignItems: "center",
                gap: theme.spacing(1),
                ...theme.padding(1, 2),
                backgroundColor: colors.background,
                borderColor: colors.border,
                ...style
            }}
        >
            <Icon color={colors.main} />
            <div style={{display: "flex", flexGrow: 1}}>
                {typeof children === "string" ? <Typography color={colors.main}>{children}</Typography> : children}
            </div>
            {onClose && (
                <IconButton onClick={onClose} testId="alert-close">
                    <XIcon color={colors.main} />
                </IconButton>
            )}
        </Paper>
    );
};
