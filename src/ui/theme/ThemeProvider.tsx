import {createContext, type ReactNode, useContext, useMemo, useState} from "react";

import {type ColorSchemeMode, defaultThemes, type Theme} from "./theme.ts";

const ThemeContext = createContext<Theme>(defaultThemes.dark);

type ColorScheme = {
    mode: ColorSchemeMode;
    setMode: (mode: ColorSchemeMode) => void;
};

const ColorSchemeContext = createContext<ColorScheme>({mode: defaultThemes.dark.palette.mode, setMode: () => {}});

export type ThemeProviderProps = {
    children: ReactNode;
    /** The theme per mode, defaulting to defaultThemes. */
    themes?: Record<ColorSchemeMode, Theme>;
    /** Controls the mode from the outside, together with onModeChange. Leave out to keep the mode internally. */
    mode?: ColorSchemeMode;
    onModeChange?: (mode: ColorSchemeMode) => void;
    defaultMode?: ColorSchemeMode;
};

/** Wrap the app in this to pick the light or dark theme; useColorScheme() switches between them. */
export const ThemeProvider = ({
    children,
    themes = defaultThemes,
    mode: controlledMode,
    onModeChange,
    defaultMode = "dark"
}: ThemeProviderProps) => {
    const [internalMode, setInternalMode] = useState(defaultMode);
    const mode = controlledMode ?? internalMode;

    const colorScheme = useMemo<ColorScheme>(
        () => ({
            mode,
            setMode: next => {
                setInternalMode(next);
                onModeChange?.(next);
            }
        }),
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
