import {Stack, type StackProps} from "@mui/material";
import type {Ref} from "react";

export type ScrollAreaProps = StackProps & {
    ref?: Ref<HTMLDivElement>;
    /** Padding around the content in spacing units. */
    padding?: number;
};

/**
 * The scrolling column that fills the space it is given, so a page's header, composer and the like stay put while the
 * content scrolls. Nothing stops a page from having two side by side, like the character and conversation lists, but
 * nested ones make for a bad time with the wheel.
 */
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
