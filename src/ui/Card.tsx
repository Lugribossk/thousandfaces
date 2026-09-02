import type {ReactNode} from "react";

import {Divider} from "./Divider.tsx";
import {Paper} from "./Paper.tsx";
import {Typography} from "./Typography.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";

type SectionProps = {
    children: ReactNode;
    style?: Sx;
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
    style?: Sx;
    testId?: string;
};

export const CardHeader = ({title, subheader, action, style, testId}: CardHeaderProps) => {
    const theme = useTheme();

    return (
        <>
            <div
                testId={testId}
                style={resolveSx(theme, {
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 1,
                    pt: 2,
                    px: 2,
                    pb: 1,
                    ...style
                })}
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
        <div
            testId={testId}
            style={resolveSx(theme, {display: "flex", flexDirection: "column", pt: 1, px: 2, pb: 2, ...style})}
        >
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
            style={resolveSx(theme, {
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: 1,
                p: 1,
                ...style
            })}
        >
            {children}
        </div>
    );
};
