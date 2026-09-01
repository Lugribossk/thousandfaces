import type {StyleDesc} from "@gpuix/react";
import type {ReactNode} from "react";

import {Divider} from "./Divider.tsx";
import {Paper} from "./Paper.tsx";
import {Typography} from "./Typography.tsx";
import {useTheme} from "./theme.ts";

type SectionProps = {
    children: ReactNode;
    /** Extra styles merged on top of the section's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. */
    testId?: string;
};

export type CardProps = SectionProps;

/** A raised surface, composed with CardHeader/CardContent/CardActions as children. */
export const Card = ({children, style, testId}: CardProps) => (
    <Paper testId={testId} style={style}>
        {children}
    </Paper>
);

export type CardHeaderProps = {
    /** A string renders as an h3 Typography; pass a node to take over. */
    title: ReactNode;
    /** A string renders as a caption Typography; pass a node to take over. */
    subheader?: ReactNode;
    /** Shown at the trailing edge, e.g. an IconButton. */
    action?: ReactNode;
    /** Extra styles merged on top of the header's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. */
    testId?: string;
};

export const CardHeader = ({title, subheader, action, style, testId}: CardHeaderProps) => {
    const theme = useTheme();

    return (
        <>
            <div
                testId={testId}
                style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: theme.spacing(1),
                    ...theme.padding(2, 2, 1),
                    ...style
                }}
            >
                <div style={{display: "flex", flexDirection: "column", flexGrow: 1}}>
                    {typeof title === "string" ? <Typography variant="h3">{title}</Typography> : title}
                    {typeof subheader === "string" ? <Typography variant="caption">{subheader}</Typography> : subheader}
                </div>
                {action}
            </div>
            <Divider />
        </>
    );
};

export type CardContentProps = SectionProps;

export const CardContent = ({children, style, testId}: CardContentProps) => {
    const theme = useTheme();

    return (
        <div testId={testId} style={{display: "flex", flexDirection: "column", ...theme.padding(1, 2, 2), ...style}}>
            {children}
        </div>
    );
};

export type CardActionsProps = SectionProps;

export const CardActions = ({children, style, testId}: CardActionsProps) => {
    const theme = useTheme();

    return (
        <div
            testId={testId}
            style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: theme.spacing(1),
                ...theme.padding(1),
                ...style
            }}
        >
            {children}
        </div>
    );
};
