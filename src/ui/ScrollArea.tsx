import {Stack, type StackProps} from "@mui/material";
import type {Ref} from "react";

export type ScrollAreaProps = StackProps & {
    ref?: Ref<HTMLDivElement>;
    /** Padding around the content in spacing units. */
    padding?: number;
};

/** The scrolling column that fills the rest of a page under its header. Only one per page should scroll. */
export const ScrollArea = ({padding = 0, sx, ...props}: ScrollAreaProps) => (
    <Stack
        {...props}
        sx={[
            // Children keep their height rather than shrinking to fit, which Cards with their hidden overflow would.
            {flexGrow: 1, minHeight: 0, overflowY: "auto", p: padding, "& > *": {flexShrink: 0}},
            ...(Array.isArray(sx) ? sx : [sx])
        ]}
    />
);
