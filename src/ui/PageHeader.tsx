import {Divider, IconButton, Stack, Typography} from "@mui/material";
import type {ReactNode} from "react";

import {ArrowLeftIcon} from "./icons/Icons.tsx";

export type PageHeaderProps = {
    /** A string renders as a heading; pass a node for a title with a caption under it. */
    title: ReactNode;
    /** Where the back button goes. No button without it. */
    backTo?: string;
    /** Shown before the title, e.g. a PortraitAvatar. */
    avatar?: ReactNode;
    /** Shown at the trailing edge. */
    children?: ReactNode;
    /** Heading variant for a string title. */
    variant?: "h2" | "h3";
};

/** The row at the top of every page, with a divider under it. */
export const PageHeader = ({title, backTo, avatar, children, variant = "h2"}: PageHeaderProps) => (
    <>
        {/* 64px is a 40px icon button plus the padding, so headers are the same height whether or not they have one
            and a sidebar's lines up with the one of the pane beside it. */}
        <Stack direction="row" spacing={1} sx={{alignItems: "center", minHeight: 64, px: 2, py: 1.5}}>
            {backTo && (
                <IconButton href={backTo} data-testid="back">
                    <ArrowLeftIcon />
                </IconButton>
            )}
            {avatar}
            {typeof title === "string" && (
                <Typography variant={variant} noWrap sx={{flexGrow: 1}}>
                    {title}
                </Typography>
            )}
            {typeof title !== "string" && title}
            {children}
        </Stack>
        <Divider />
    </>
);
