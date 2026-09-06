import Type, {type Static} from "typebox";
import {Check, Clean, Errors} from "typebox/value";

/**
 * The part of a UI theme that is data, in the shape of Mui's theme options but limited to what JSON can hold and what a
 * theme may change: colors, font and corner radius. Stored as JSON in the theme table and turned into a Mui theme by
 * theme.tsx. Kept free of React so the migrations and tests can use it too. The schema doubles as the JSON Schema for
 * theme files, written to docs/themes by generateThemeSchema.ts.
 */

const color = (description = "A CSS hex color like #1a2b3c, with an optional alpha byte.") =>
    Type.String({pattern: "^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$", description});

const themeColor = Type.Object({main: color(), light: color(), dark: color(), contrastText: color()});

const themeDefinitionSchema = Type.Object({
    mode: Type.Union([Type.Literal("light"), Type.Literal("dark")], {
        description: "Whether the theme is light or dark, which Mui uses for the shades it derives."
    }),
    palette: Type.Object({
        primary: themeColor,
        success: themeColor,
        info: themeColor,
        warning: themeColor,
        error: themeColor,
        text: Type.Object({
            primary: color(),
            secondary: color(),
            dialogue: color("Spoken lines in messages."),
            action: color("Actions between asterisks in messages.")
        }),
        background: Type.Object({default: color(), paper: color()}),
        divider: color()
    }),
    typography: Type.Optional(
        Type.Object({
            fontFamily: Type.Optional(Type.String({description: "A CSS font-family list."}))
        })
    ),
    shape: Type.Optional(
        Type.Object({
            borderRadius: Type.Optional(Type.Number({minimum: 0, maximum: 32, description: "Corner radius in pixels."}))
        })
    )
});

/** A theme file as imported: the definition plus the name to list it under. */
export const themeFileSchema = Type.Object(
    {
        $schema: Type.Optional(Type.String({description: "For editors; ignored by the app."})),
        name: Type.String({minLength: 1, description: "The name the theme is listed under."}),
        ...themeDefinitionSchema.properties
    },
    {title: "Thousand Faces theme"}
);

export type ThemeDefinition = Static<typeof themeDefinitionSchema>;
type ThemeFile = Static<typeof themeFileSchema>;

/**
 * Checks that the parsed JSON is a theme file and returns it with unknown fields dropped, or throws saying what is wrong
 * where, e.g. "palette.divider: Expected string to match pattern ...".
 */
export const parseThemeFile = (value: unknown): ThemeFile => {
    if (!Check(themeFileSchema, value)) {
        const [first] = Errors(themeFileSchema, value);
        const path = first?.instancePath.slice(1).replaceAll("/", ".");
        throw new Error(`${path ? `${path}: ` : "The theme file: "}${first?.message ?? "not a theme file."}`);
    }
    const {$schema: _ignored, ...file} = Clean(themeFileSchema, value) as ThemeFile;
    return {...file, name: file.name.trim()};
};

/** The themes the app ships with, seeded into the theme table by the initial migration. */
export const builtinThemes: ThemeFile[] = [
    {
        name: "Dark",
        mode: "dark",
        palette: {
            primary: {main: "#3b82f6", light: "#60a5fa", dark: "#2563eb", contrastText: "#ffffff"},
            success: {main: "#4ade80", light: "#86efac", dark: "#22c55e", contrastText: "#000000"},
            info: {main: "#60a5fa", light: "#93c5fd", dark: "#3b82f6", contrastText: "#000000"},
            warning: {main: "#fbbf24", light: "#fcd34d", dark: "#f59e0b", contrastText: "#000000"},
            error: {main: "#f87171", light: "#fca5a5", dark: "#ef4444", contrastText: "#ffffff"},
            text: {primary: "#e5e5e5", secondary: "#a1a1aa", dialogue: "#f2c179", action: "#b8a9e6"},
            background: {default: "#1a1a1a", paper: "#242428"},
            divider: "#3a3a40"
        }
    },
    {
        name: "Light",
        mode: "light",
        palette: {
            primary: {main: "#2563eb", light: "#3b82f6", dark: "#1d4ed8", contrastText: "#ffffff"},
            success: {main: "#16a34a", light: "#22c55e", dark: "#15803d", contrastText: "#ffffff"},
            info: {main: "#0284c7", light: "#0ea5e9", dark: "#0369a1", contrastText: "#ffffff"},
            warning: {main: "#d97706", light: "#f59e0b", dark: "#b45309", contrastText: "#ffffff"},
            error: {main: "#dc2626", light: "#ef4444", dark: "#b91c1c", contrastText: "#ffffff"},
            text: {primary: "#18181b", secondary: "#71717a", dialogue: "#9a5b00", action: "#6b4fbb"},
            background: {default: "#f4f4f5", paper: "#ffffff"},
            divider: "#d4d4d8"
        }
    }
];
