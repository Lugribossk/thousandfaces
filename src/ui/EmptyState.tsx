import {Stack, Typography} from "@mui/material";

/** A line of quiet text centered in the space a list or pane would fill, for when there is nothing to show. */
export const EmptyState = ({children}: {children: string}) => (
    <Stack sx={{flexGrow: 1, alignItems: "center", justifyContent: "center", p: 3}}>
        <Typography color="text.secondary">{children}</Typography>
    </Stack>
);
