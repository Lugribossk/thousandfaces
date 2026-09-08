import {Box, Divider, Stack, Typography} from "@mui/material";
import type {ReactNode} from "react";

export type CardHeaderProps = {
    title: string;
    /** A caption under the title. */
    subheader?: string;
    /** Shown before the title, e.g. a PortraitAvatar. */
    avatar?: ReactNode;
    /** Shown at the trailing edge, e.g. an IconButton. */
    action?: ReactNode;
};

/** The row at the top of a Card, with a divider under it, laid out like PageHeader rather than Mui's CardHeader. */
export const CardHeader = ({title, subheader, avatar, action}: CardHeaderProps) => (
    <>
        <Stack direction="row" spacing={1} sx={{alignItems: "center", px: 2, py: 1.5}}>
            {avatar}
            <Box sx={{flexGrow: 1, minWidth: 0}}>
                <Typography variant="h3" noWrap>
                    {title}
                </Typography>
                {subheader && (
                    <Typography variant="caption" color="text.secondary" noWrap sx={{display: "block"}}>
                        {subheader}
                    </Typography>
                )}
            </Box>
            {action}
        </Stack>
        <Divider />
    </>
);
