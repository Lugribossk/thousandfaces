import {Stack, Typography} from "@mui/material";
import React from "react";

/** A line of quiet text centered in the space a list or pane would fill, for when there is nothing to show. */
export const EmptyState: React.FunctionComponent<{children: string}> = ({children}) => (
    <Stack sx={{flexGrow: 1, alignItems: "center", justifyContent: "center", p: 3}}>
        <Typography color="text.secondary">{children}</Typography>
    </Stack>
);
