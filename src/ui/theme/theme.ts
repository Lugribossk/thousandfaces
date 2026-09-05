import type {StyleDesc} from "@gpuix/react";
import type {JSX} from "@gpuix/react/jsx-runtime";
import {cloneDeep, merge} from "es-toolkit";

// Shaped like Mui's theme (palette, spacing, shape, typography) so the naming is familiar.
// Deliberate divergences, for gpuix styles that only take numbers:
// - spacing(n) returns a pixel number instead of a "8px" string, and only takes a single argument.
// - The sx shorthands (see sx.ts) are resolved by every component's style prop; there is no separate sx prop.
// Light/dark mode swaps the palette through createTheme() instead of Mui's colorSchemes/CSS variables.

export type Severity = "success" | "info" | "warning" | "error";

export type ColorSchemeMode = "light" | "dark";

export type PaletteColor = {
    main: string;
    light: string;
    dark: string;
    /** Text color on top of a main-colored surface. */
    contrastText: string;
};

export type Palette = Record<"primary" | Severity, PaletteColor> & {
    mode: ColorSchemeMode;
    common: {
        black: string;
        white: string;
    };
    text: {
        primary: string;
        secondary: string;
        /** Spoken lines in roleplay messages, set apart from the narration around them. */
        dialogue: string;
    };
    background: {
        /** The window background. */
        default: string;
        /** Background of raised surfaces like Paper and Card. */
        paper: string;
    };
    /** Borders around surfaces and the Divider color. */
    divider: string;
    action: {
        /** Translucent hover background for otherwise unpainted controls, like IconButton. */
        hover: string;
        /** Background of the selected item in a Select or list. */
        selected: string;
        /** Translucent background of a pressed control. */
        focus: string;
        /** Opacity of a disabled control. */
        disabledOpacity: number;
    };
};

export type TypographyVariant = "h1" | "h2" | "h3" | "body" | "caption" | "button";

export type TypographyStyle = {
    fontSize: number;
    lineHeight: number;
    fontWeight: number;
    /** Text color of this variant, defaulting to palette.text.primary. */
    color?: string;
};

export type Theme = {
    palette: Palette;
    /** Pixel size of the given number of spacing units, of 8px each. */
    spacing: (units: number) => number;
    shape: {
        /** Corner radius of components like buttons, in pixels. */
        borderRadius: number;
    };
    /** Text styles per Typography variant, plus the font they all share. Not bound to the spacing unit. */
    typography: Record<TypographyVariant, TypographyStyle> & {
        /**
         * Family name of a font installed on the system. gpuix has no way to bundle a font file, so this must exist on the
         * machine or GPUI falls back to its own default.
         */
        fontFamily: string;
        fontWeightRegular: number;
        fontWeightMedium: number;
        fontWeightBold: number;
    };
};

/**
 * The given color with its alpha channel set to opacity (0 to 1), like Mui's alpha().
 * Takes #rgb, #rrggbb, rgb() and rgba() colors.
 */
export const alpha = (color: string, opacity: number): string => {
    const rgb = parseRgb(color);
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${opacity})`;
};

/** The given color darkened by coefficient (0 to 1, where 1 is black), like Mui's darken(). */
export const darken = (color: string, coefficient: number): string => {
    const rgb = parseRgb(color).map(channel => Math.round(channel * (1 - coefficient)));
    return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
};

const parseRgb = (color: string): [number, number, number] => {
    if (color.startsWith("#")) {
        const hex = color.length === 4 ? color.slice(1).replace(/./g, "$&$&") : color.slice(1);
        const value = Number.parseInt(hex.slice(0, 6), 16);
        return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
    }
    const match = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(color);
    if (!match) {
        throw new Error(`Unsupported color format: ${color}`);
    }
    return [Number(match[1]), Number(match[2]), Number(match[3])];
};

const common = {
    black: "#000000",
    white: "#ffffff"
};

export const darkPalette: Palette = {
    mode: "dark",
    common: common,
    primary: {main: "#3b82f6", light: "#60a5fa", dark: "#2563eb", contrastText: "#ffffff"},
    success: {main: "#4ade80", light: "#86efac", dark: "#22c55e", contrastText: "#000000"},
    info: {main: "#60a5fa", light: "#93c5fd", dark: "#3b82f6", contrastText: "#000000"},
    warning: {main: "#fbbf24", light: "#fcd34d", dark: "#f59e0b", contrastText: "#000000"},
    error: {main: "#f87171", light: "#fca5a5", dark: "#ef4444", contrastText: "#ffffff"},
    text: {
        primary: "#e5e5e5",
        secondary: "#a1a1aa",
        dialogue: "#f2c179"
    },
    background: {
        default: "#1a1a1a",
        paper: "#242428"
    },
    divider: "#3a3a40",
    action: {
        hover: "rgba(255, 255, 255, 0.08)",
        selected: "rgba(59, 130, 246, 0.18)",
        focus: "rgba(255, 255, 255, 0.2)",
        disabledOpacity: 0.5
    }
};

export const lightPalette: Palette = {
    mode: "light",
    common: common,
    primary: {main: "#2563eb", light: "#3b82f6", dark: "#1d4ed8", contrastText: "#ffffff"},
    success: {main: "#16a34a", light: "#22c55e", dark: "#15803d", contrastText: "#ffffff"},
    info: {main: "#0284c7", light: "#0ea5e9", dark: "#0369a1", contrastText: "#ffffff"},
    warning: {main: "#d97706", light: "#f59e0b", dark: "#b45309", contrastText: "#ffffff"},
    error: {main: "#dc2626", light: "#ef4444", dark: "#b91c1c", contrastText: "#ffffff"},
    text: {
        primary: "#18181b",
        secondary: "#71717a",
        dialogue: "#9a5b00"
    },
    background: {
        default: "#f4f4f5",
        paper: "#ffffff"
    },
    divider: "#d4d4d8",
    action: {
        hover: "rgba(0, 0, 0, 0.05)",
        selected: "rgba(37, 99, 235, 0.12)",
        focus: "rgba(0, 0, 0, 0.14)",
        disabledOpacity: 0.5
    }
};

const spacing: Theme["spacing"] = units => units * 8;

// The platform UI fonts, as gpuix itself defaults to, except for the variable Segoe on Windows 11 since the static Segoe UI has no medium weight.
const defaultFontFamily =
    process.platform === "win32"
        ? "Segoe UI Variable Text"
        : process.platform === "darwin"
          ? "Helvetica"
          : "DejaVu Sans";

type DeepPartial<T> = T extends object ? {[K in keyof T]?: DeepPartial<T[K]>} : T;

export type ThemeOptions = DeepPartial<Pick<Theme, "palette" | "shape" | "typography">>;

/** Builds a theme from the given overrides deep merged onto the defaults (the dark palette). */
export const createTheme = (options: ThemeOptions = {}): Theme => {
    // The palette first, since the typography defaults are derived from it.
    const palette = merge(cloneDeep(darkPalette), options.palette ?? {});

    const shape: Theme["shape"] = {
        borderRadius: 6
    };
    const typography: Theme["typography"] = {
        fontFamily: defaultFontFamily,
        fontWeightRegular: 400,
        fontWeightMedium: 500,
        fontWeightBold: 700,
        h1: {fontSize: 32, fontWeight: 700, lineHeight: 40},
        h2: {fontSize: 24, fontWeight: 600, lineHeight: 32},
        h3: {fontSize: 18, fontWeight: 600, lineHeight: 26},
        body: {fontSize: 14, fontWeight: 400, lineHeight: 20},
        caption: {fontSize: 12, fontWeight: 400, lineHeight: 16, color: palette.text.secondary},
        button: {fontSize: 14, fontWeight: 500, lineHeight: 20}
    };

    return {
        palette: palette,
        spacing: spacing,
        shape: merge(shape, options.shape ?? {}),
        typography: merge(typography, options.typography ?? {})
    };
};

/** The theme object used by gpuix's native text elements (input, textarea, code, markdown, diff). */
type NativeTheme = NonNullable<JSX.IntrinsicElements["input"]["theme"]>;

const nativeThemes = new WeakMap<Theme, NativeTheme>();

/**
 * Cached per theme so the prop keeps its identity across renders; the reconciler resends a custom prop whenever the
 * object changes, which for a text field would mean re-sending the whole theme on every keystroke.
 */
export const toNativeTheme = (theme: Theme): NativeTheme => {
    let native = nativeThemes.get(theme);
    if (!native) {
        native = {
            appearance: theme.palette.mode,
            bg: theme.palette.background.default,
            border: theme.palette.divider,
            text: theme.palette.text.primary,
            textMuted: theme.palette.text.secondary,
            accent: theme.palette.primary.main,
            caret: theme.palette.primary.main,
            fontSans: theme.typography.fontFamily,
            metrics: {
                mdTextSize: theme.typography.body.fontSize,
                mdLineHeight: theme.typography.body.lineHeight
            }
        };
        nativeThemes.set(theme, native);
    }
    return native;
};

const messageThemes = new WeakMap<Theme, NativeTheme>();

/**
 * The native theme for message bodies: speech is sent to the markdown element as code spans, so code is drawn in the
 * dialogue color, in the regular font and without the code wash. Cached per theme like toNativeTheme.
 */
export const toMessageTheme = (theme: Theme): NativeTheme => {
    let native = messageThemes.get(theme);
    if (!native) {
        native = {
            ...toNativeTheme(theme),
            codeText: theme.palette.text.dialogue,
            codeWash: "rgba(0, 0, 0, 0)",
            fontMono: theme.typography.fontFamily
        };
        messageThemes.set(theme, native);
    }
    return native;
};

export const defaultThemes: Record<ColorSchemeMode, Theme> = {
    dark: createTheme(),
    light: createTheme({palette: lightPalette})
};
