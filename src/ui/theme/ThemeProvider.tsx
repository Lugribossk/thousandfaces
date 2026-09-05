import {CssBaseline, ThemeProvider as MuiThemeProvider} from "@mui/material";
import {createContext, type ReactNode, useContext, useMemo} from "react";

import {type ColorSchemeMode, themes} from "./theme.tsx";

type ColorScheme = {
    mode: ColorSchemeMode;
    /** Asks the owner of the ThemeProvider to switch mode. Does nothing if it does not listen. */
    setMode: (mode: ColorSchemeMode) => void;
};

const ColorSchemeContext = createContext<ColorScheme>({mode: "dark", setMode: () => {}});

export type ThemeProviderProps = {
    children: ReactNode;
    mode?: ColorSchemeMode;
    /** Called when something below asks to switch through useColorScheme(). The owner decides whether mode follows. */
    onModeChange?: (mode: ColorSchemeMode) => void;
};

/** Wrap the app in this to pick the light or dark theme. The mode is owned by whoever renders it, e.g. a setting. */
export const ThemeProvider = ({children, mode = "dark", onModeChange}: ThemeProviderProps) => {
    const colorScheme = useMemo<ColorScheme>(
        () => ({mode, setMode: next => onModeChange?.(next)}),
        [mode, onModeChange]
    );

    return (
        <ColorSchemeContext.Provider value={colorScheme}>
            <MuiThemeProvider theme={themes[mode]}>
                <CssBaseline />
                {children}
            </MuiThemeProvider>
        </ColorSchemeContext.Provider>
    );
};

export const useColorScheme = (): ColorScheme => useContext(ColorSchemeContext);
