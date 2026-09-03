import {createContext, type ReactNode, useContext, useMemo} from "react";

import {type ColorSchemeMode, defaultThemes, type Theme} from "./theme.ts";

const ThemeContext = createContext<Theme>(defaultThemes.dark);

type ColorScheme = {
    mode: ColorSchemeMode;
    /** Asks the owner of the ThemeProvider to switch mode. Does nothing if it does not listen. */
    setMode: (mode: ColorSchemeMode) => void;
};

const ColorSchemeContext = createContext<ColorScheme>({mode: defaultThemes.dark.palette.mode, setMode: () => {}});

export type ThemeProviderProps = {
    children: ReactNode;
    /** The theme per mode, defaulting to defaultThemes. */
    themes?: Record<ColorSchemeMode, Theme>;
    mode?: ColorSchemeMode;
    /** Called when something below asks to switch through useColorScheme(). The owner decides whether mode follows. */
    onModeChange?: (mode: ColorSchemeMode) => void;
};

/** Wrap the app in this to pick the light or dark theme. The mode is owned by whoever renders it, e.g. a setting. */
export const ThemeProvider = ({children, themes = defaultThemes, mode = "dark", onModeChange}: ThemeProviderProps) => {
    const colorScheme = useMemo<ColorScheme>(
        () => ({mode, setMode: next => onModeChange?.(next)}),
        [mode, onModeChange]
    );

    return (
        <ColorSchemeContext.Provider value={colorScheme}>
            <ThemeContext.Provider value={themes[mode]}>{children}</ThemeContext.Provider>
        </ColorSchemeContext.Provider>
    );
};

export const useTheme = (): Theme => useContext(ThemeContext);

export const useColorScheme = (): ColorScheme => useContext(ColorSchemeContext);
