import {CssBaseline, ThemeProvider as MuiThemeProvider} from "@mui/material";
import {type ReactNode, useEffect, useMemo} from "react";

import {createMuiTheme} from "./muiTheme.tsx";
import type {ThemeDefinition} from "./themeDefinition.ts";

export type ThemeProviderProps = {
    children: ReactNode;
    /** The colors and font to build the theme from, a row of the theme table. */
    definition: ThemeDefinition;
};

/** Merge the selected user theme with the Mui theme and provide that to Mui components. */
export const ThemeProvider = ({children, definition}: ThemeProviderProps) => {
    // Keyed on the content: the definition comes out of the database as a new object on every render.
    const definitionJson = JSON.stringify(definition);
    const theme = useMemo(() => createMuiTheme(JSON.parse(definitionJson) as ThemeDefinition), [definitionJson]);

    // The page behind the app, which shows during loading and in scrollbars.
    useEffect(() => {
        document.documentElement.style.backgroundColor = definition.palette.background.default;
        document.documentElement.style.colorScheme = definition.mode;
    }, [definition]);

    return (
        <MuiThemeProvider theme={theme}>
            <CssBaseline />
            {children}
        </MuiThemeProvider>
    );
};
