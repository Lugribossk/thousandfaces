import {Stack, type StackProps} from "@mui/material";
import React from "react";

/**
 * The height of Mui's small outlined input with the theme's 14px font: a 20px line plus 8.5px of padding above and below.
 * Fixed here since the field may have helper text below it, which rules out stretching the row.
 */
const inputHeight = 37;

/** A TextField or Select with a Button beside it, aligned to the top and with the button as tall as the input. */
export const FieldRow: React.FunctionComponent<StackProps> = ({sx, ...props}) => (
    <Stack
        direction="row"
        spacing={1}
        {...props}
        sx={[
            {alignItems: "flex-start", "& > .MuiButton-root": {height: inputHeight}},
            ...(Array.isArray(sx) ? sx : [sx])
        ]}
    />
);
