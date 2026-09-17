import {CardContent, Stack, Typography} from "@mui/material";
import React, {type ReactNode} from "react";

/** A labelled part of a Card, as its own CardContent so Dividers between sections reach the card's edges. */
export const CardSection: React.FunctionComponent<{label: string; children: ReactNode}> = ({label, children}) => (
    <CardContent component={Stack} spacing={0.5}>
        <Typography variant="caption" color="text.secondary">
            {label}
        </Typography>
        {children}
    </CardContent>
);
