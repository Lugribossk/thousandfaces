import type {StyleDesc} from "@gpuix/react";

import type {Palette, Theme} from "./theme.ts";

/** Dotted paths to the string values of the palette, e.g. "primary.main" or "divider". */
type StringPaths<T> = {
    [K in keyof T & string]: T[K] extends string ? K : T[K] extends object ? `${K}.${StringPaths<T[K]>}` : never;
}[keyof T & string];

export type PaletteColorPath = Exclude<StringPaths<Palette>, "mode">;

/** A palette path like "primary.main", or any color literal like "#fff" or "rgba(...)". */
export type Color = PaletteColorPath | (string & {});

const spacingShorthands = {
    p: ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"],
    px: ["paddingLeft", "paddingRight"],
    py: ["paddingTop", "paddingBottom"],
    pt: ["paddingTop"],
    pr: ["paddingRight"],
    pb: ["paddingBottom"],
    pl: ["paddingLeft"],
    m: ["marginTop", "marginRight", "marginBottom", "marginLeft"],
    mx: ["marginLeft", "marginRight"],
    my: ["marginTop", "marginBottom"],
    mt: ["marginTop"],
    mr: ["marginRight"],
    mb: ["marginBottom"],
    ml: ["marginLeft"],
    gap: ["gap"],
    rowGap: ["rowGap"],
    columnGap: ["columnGap"]
} satisfies Record<string, (keyof StyleDesc)[]>;

const colorKeys = {
    color: "color",
    backgroundColor: "backgroundColor",
    bgcolor: "backgroundColor",
    borderColor: "borderColor"
} satisfies Record<string, keyof StyleDesc>;

type SpacingShorthand = keyof typeof spacingShorthands;
type ColorKey = keyof typeof colorKeys;

type SxBase = Omit<StyleDesc, SpacingShorthand | ColorKey | "hover" | "active"> &
    /** In spacing units, unlike the full padding/margin names which stay in pixels. */
    Partial<Record<SpacingShorthand, number>> &
    Partial<Record<ColorKey, Color>>;

/**
 * A gpuix style extended with Mui-like shorthands: p/px/py/pt/... and m/mx/... in spacing units (as are gap, rowGap and columnGap),
 * bgcolor, and palette paths like "primary.main" for any color. A full property name wins over a shorthand covering the same side.
 */
export type Sx = SxBase & {
    hover?: SxBase;
    active?: SxBase;
};

const isSpacingShorthand = (key: string): key is SpacingShorthand => key in spacingShorthands;
const isColorKey = (key: string): key is ColorKey => key in colorKeys;

/** Looks a dotted path up in the palette, passing anything else (like "#fff") through. */
const resolveColor = (theme: Theme, value: string): string => {
    let node: unknown = theme.palette;
    for (const part of value.split(".")) {
        if (typeof node !== "object" || node === null || !(part in node)) {
            return value;
        }
        node = (node as Record<string, unknown>)[part];
    }
    return typeof node === "string" ? node : value;
};

/** Turns an Sx into the plain gpuix style it stands for. Don't use this in application code, use Box instead.*/
export const resolveSx = (theme: Theme, sx: Sx): StyleDesc => {
    const style: Record<string, unknown> = {};
    // Shorthands first, so a full name set alongside wins.
    for (const [key, value] of Object.entries(sx)) {
        if (isSpacingShorthand(key) && value !== undefined) {
            for (const target of spacingShorthands[key]) {
                style[target] = theme.spacing(value as number);
            }
        }
    }
    for (const [key, value] of Object.entries(sx)) {
        if (value === undefined || isSpacingShorthand(key)) {
            continue;
        }
        if (isColorKey(key)) {
            style[colorKeys[key]] = resolveColor(theme, value as string);
        } else if (key === "hover" || key === "active") {
            style[key] = resolveSx(theme, value as SxBase);
        } else {
            style[key] = value;
        }
    }
    return style as StyleDesc;
};
