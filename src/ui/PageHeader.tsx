import {Divider, IconButton, Stack, Tooltip, Typography} from "@mui/material";
import React, {type ReactNode} from "react";

import {ArrowLeftIcon} from "./icons/Icons.tsx";

/** The row at the top of every page, with a divider under it. */
export const PageHeader: React.FunctionComponent<{
    /** A string renders as a heading; pass a node for a title with a caption under it. */
    title: ReactNode;
    /** Where the back button goes. No button without it. */
    backTo?: string;
    /** History state for the back button's navigation, whatever the page it goes to expects. */
    backState?: unknown;
    /** Greys out the back button and explains why in its tooltip, e.g. while a form has unsaved changes. */
    backDisabledReason?: string;
    /** Shown before the title, e.g. a PortraitAvatar. */
    avatar?: ReactNode;
    /** Shown at the trailing edge. */
    children?: ReactNode;
    /** Heading variant for a string title. The pages that fill the window take "h2". */
    variant?: "h2" | "h3";
}> = ({title, backTo, backState, backDisabledReason, avatar, children, variant = "h3"}) => (
    <>
        {/* 64px is a 40px icon button plus the padding, so headers are the same height whether or not they have one
            and a sidebar's lines up with the one of the pane beside it. */}
        <Stack direction="row" spacing={1} sx={{alignItems: "center", minHeight: 64, px: 2, py: 1.5}}>
            {backTo && !backDisabledReason && (
                <IconButton href={backTo} hrefState={backState} data-testid="back">
                    <ArrowLeftIcon />
                </IconButton>
            )}
            {backTo && backDisabledReason && (
                <Tooltip title={backDisabledReason}>
                    {/* Disabled buttons fire no events, so the tooltip needs an element that does. */}
                    <span>
                        <IconButton disabled data-testid="back">
                            <ArrowLeftIcon />
                        </IconButton>
                    </span>
                </Tooltip>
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
