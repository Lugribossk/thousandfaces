import Type, {type Static} from "typebox";
import {Check, Clean, Errors} from "typebox/value";

/**
 * The part of a UI theme that is data, in the shape of Mui's theme options but limited to what JSON can hold and what a
 * theme may change: colors, font and corner radius. Stored as JSON in the theme table and turned into a Mui theme by
 * theme.tsx. Kept free of React so the migrations and tests can use it too. The schema doubles as the JSON Schema for
 * theme files, written to assets/themes by generateThemeSchema.ts.
 */

const color = (description = "A CSS hex color like #1a2b3c, with an optional alpha byte.") =>
    Type.String({pattern: "^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$", description});

const themeColor = Type.Object({main: color(), light: color(), dark: color(), contrastText: color()});

// A theme file comes from elsewhere and the font names go into the stylesheet as they are, so the characters that would
// end the declaration and start another are not allowed.
const fontFamily = (description: string) => Type.String({pattern: "^[^;{}<>\\\\]+$", description});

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
        background: Type.Object({
            default: color(),
            paper: color(),
            user: Type.Optional(color("The user's message bubbles, the default background unless given."))
        }),
        divider: color()
    }),
    typography: Type.Optional(
        Type.Object({
            fontFamily: Type.Optional(fontFamily("A CSS font-family list.")),
            headingFontFamily: Type.Optional(
                fontFamily("A CSS font-family list for headings and titles, the body font unless given.")
            ),
            fontSize: Type.Optional(
                Type.Number({
                    minimum: 12,
                    maximum: 18,
                    description:
                        "Size of body text in pixels, 14 unless given. Smaller text follows it one and two below."
                })
            ),
            fontWeight: Type.Optional(
                Type.Number({
                    minimum: 100,
                    maximum: 600,
                    description:
                        "Weight of body text, 400 unless given. Medium is 100 more. Variable fonts take any value, others only their available weights."
                })
            )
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
    },
    // The two serif themes use fonts bundled with the app, see renderer.tsx, with system serifs as fallbacks.
    {
        name: "Sepia",
        mode: "light",
        // Both serifs have a smaller x-height than Segoe, so they need a pixel more to read as the same size.
        typography: {fontFamily: '"Lora Variable", Georgia, "Times New Roman", serif', fontSize: 15},
        shape: {borderRadius: 2},
        palette: {
            primary: {main: "#8a5a2b", light: "#a8743f", dark: "#6b4420", contrastText: "#ffffff"},
            success: {main: "#5b7f3a", light: "#7a9c58", dark: "#43612a", contrastText: "#ffffff"},
            info: {main: "#5a6f8a", light: "#7a8ea8", dark: "#43546a", contrastText: "#ffffff"},
            warning: {main: "#b7791f", light: "#d0973f", dark: "#8d5c15", contrastText: "#ffffff"},
            error: {main: "#a83a2b", light: "#c65a4a", dark: "#7f2a1f", contrastText: "#ffffff"},
            text: {primary: "#3b2f24", secondary: "#7a6a5a", dialogue: "#7a3e12", action: "#5a4a8a"},
            background: {default: "#f3ead9", paper: "#faf4e8"},
            divider: "#d9ccb4"
        }
    },
    {
        name: "Umber",
        mode: "dark",
        // Literata is drawn heavy for print sizes and light text on dark looks bolder still, so it runs lighter.
        typography: {
            fontFamily: '"Literata Variable", Georgia, "Times New Roman", serif',
            fontSize: 15,
            fontWeight: 300
        },
        shape: {borderRadius: 2},
        palette: {
            primary: {main: "#d9a45b", light: "#e6bb7d", dark: "#b98436", contrastText: "#2b2622"},
            success: {main: "#8fb573", light: "#a9c993", dark: "#6f9455", contrastText: "#1f1b17"},
            info: {main: "#86a3c2", light: "#a3bbd4", dark: "#6683a3", contrastText: "#1f1b17"},
            warning: {main: "#e0a83a", light: "#eabd65", dark: "#bf8a22", contrastText: "#1f1b17"},
            error: {main: "#d9695a", light: "#e58a7e", dark: "#b64d3f", contrastText: "#ffffff"},
            text: {primary: "#ece3d5", secondary: "#b3a595", dialogue: "#f0c27a", action: "#c9b8ef"},
            background: {default: "#2b2622", paper: "#352f2a"},
            divider: "#4d443c"
        }
    }
];
