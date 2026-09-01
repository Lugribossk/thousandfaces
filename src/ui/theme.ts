import type {StyleDesc} from "@gpuix/react";
import {createContext, useContext} from "react";

export type Severity = "success" | "info" | "warning" | "error";

export type SeverityColors = {
    /** Icon and text color. */
    main: string;
    /** Tinted surface background. */
    background: string;
    /** Tinted border around that surface. */
    border: string;
};

export type TypographyVariant = "h1" | "h2" | "h3" | "body" | "caption";

export type TypographyStyle = {
    fontSize: number;
    lineHeight: number;
    fontWeight?: number;
    /** Text color of this variant, defaulting to colors.text. */
    color?: string;
};

export type Theme = {
    colors: {
        background: string;
        /** Background of raised surfaces like Card. */
        surface: string;
        /** Borders around surfaces. */
        border: string;
        text: string;
        textMuted: string;
        primary: string;
        primaryHover: string;
        primaryActive: string;
        /** Text color on top of a primary-colored surface. */
        primaryContrast: string;
        /** Hover wash on top of otherwise unpainted surfaces, like IconButton. */
        surfaceHover: string;
        surfaceActive: string;
        /** Wash over the window behind a Dialog. */
        backdrop: string;
        /** Background of the selected item in a Select or list. */
        selected: string;
    };
    /** Pixel size of one spacing unit; all component spacing is a multiple of this. */
    spacingUnit: number;
    /** Pixel size of the given number of spacing units. */
    spacing: (units: number) => number;
    /**
     * Padding styles from spacing units, expanding like the CSS shorthand:
     * (all) | (vertical, horizontal) | (top, horizontal, bottom) | (top, right, bottom, left).
     * Spread the result into a style object: {...theme.padding(1, 2)}.
     */
    padding: (
        ...units: [number] | [number, number] | [number, number, number] | [number, number, number, number]
    ) => StyleDesc;
    /** Corner radius of components like buttons, in pixels. */
    radius: number;
    /** Text styles per Typography variant. Not bound to the spacing unit. */
    typography: Record<TypographyVariant, TypographyStyle>;
    /** Colors per severity, for components like Alert. */
    severity: Record<Severity, SeverityColors>;
};

const defaultColors: Theme["colors"] = {
    background: "#1a1a1a",
    surface: "#242428",
    border: "#3a3a40",
    text: "#e5e5e5",
    textMuted: "#a1a1aa",
    primary: "#3b82f6",
    primaryHover: "#2563eb",
    primaryActive: "#1d4ed8",
    primaryContrast: "#ffffff",
    surfaceHover: "rgba(255, 255, 255, 0.08)",
    surfaceActive: "rgba(255, 255, 255, 0.14)",
    backdrop: "rgba(0, 0, 0, 0.25)",
    selected: "rgba(59, 130, 246, 0.18)"
};

const defaultSpacing: Theme["spacing"] = units => units * 8;

export const defaultTheme: Theme = {
    colors: defaultColors,
    spacingUnit: 8,
    spacing: defaultSpacing,
    padding: (...units) => {
        const [top, right = top, bottom = top, left = right] = units;
        return {
            paddingTop: defaultSpacing(top),
            paddingRight: defaultSpacing(right),
            paddingBottom: defaultSpacing(bottom),
            paddingLeft: defaultSpacing(left)
        };
    },
    radius: 6,
    typography: {
        h1: {fontSize: 32, fontWeight: 700, lineHeight: 40},
        h2: {fontSize: 24, fontWeight: 600, lineHeight: 32},
        h3: {fontSize: 18, fontWeight: 600, lineHeight: 26},
        body: {fontSize: 14, lineHeight: 20},
        caption: {fontSize: 12, lineHeight: 16, color: defaultColors.textMuted}
    },
    severity: {
        success: {main: "#4ade80", background: "rgba(34, 197, 94, 0.12)", border: "rgba(34, 197, 94, 0.35)"},
        info: {main: "#60a5fa", background: "rgba(59, 130, 246, 0.12)", border: "rgba(59, 130, 246, 0.35)"},
        warning: {main: "#fbbf24", background: "rgba(245, 158, 11, 0.12)", border: "rgba(245, 158, 11, 0.35)"},
        error: {main: "#f87171", background: "rgba(239, 68, 68, 0.12)", border: "rgba(239, 68, 68, 0.35)"}
    }
};

const ThemeContext = createContext<Theme>(defaultTheme);

/** Wrap the app in this to use a theme other than defaultTheme. */
export const ThemeProvider = ThemeContext.Provider;

export const useTheme = (): Theme => useContext(ThemeContext);
