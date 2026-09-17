import {type Breakpoint, Stack, type StackProps} from "@mui/material";
import React, {type Ref} from "react";

/**
 * The scrolling column that fills the space it is given, so a page's header, composer and the like stay put while the
 * content scrolls. Nothing stops a page from having two side by side, like the character and conversation lists, but
 * nested ones make for a bad time with the wheel.
 */
export const ScrollArea: React.FunctionComponent<
    StackProps & {
        ref?: Ref<HTMLDivElement>;
        /** Padding around the content in spacing units. */
        padding?: number;
        /**
         * Caps the content at this breakpoint's width and centers it, while the scrollbar stays at the edge of the area.
         * Text and forms take "md", the same column the conversation uses.
         */
        maxWidth?: Breakpoint;
    }
> = ({padding = 0, maxWidth, spacing, children, sx, ...props}) => (
    <Stack
        {...props}
        spacing={maxWidth ? undefined : spacing}
        sx={[
            // Children keep their height rather than shrinking to fit, which Cards with their hidden overflow would.
            {flexGrow: 1, minHeight: 0, overflowY: "auto", p: padding, "& > *": {flexShrink: 0}},
            ...(Array.isArray(sx) ? sx : [sx])
        ]}
    >
        {!maxWidth && children}
        {maxWidth && (
            <Stack
                spacing={spacing}
                sx={theme => ({width: "100%", maxWidth: theme.breakpoints.values[maxWidth], alignSelf: "center"})}
            >
                {children}
            </Stack>
        )}
    </Stack>
);
