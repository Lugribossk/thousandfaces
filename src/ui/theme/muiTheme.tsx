import {alpha, createTheme, decomposeColor, recomposeColor, type Theme} from "@mui/material";

import {CircleAlertIcon, CircleCheckIcon, InfoIcon, TriangleAlertIcon} from "../icons/Icons.tsx";

import {MenuItemRoot, MuiWouterLink} from "./MuiWouterLink.tsx";
import type {ThemeDefinition} from "./themeDefinition.ts";

// The app's extra palette entry, typed into Mui's theme. Merging into it only works with an interface.
declare module "@mui/material/styles" {
    // oxlint-disable-next-line typescript/consistent-type-definitions
    interface TypeText {
        /** Spoken lines in roleplay messages, set apart from the narration around them. */
        dialogue: string;
        /** Actions in roleplay messages, the text between asterisks. */
        action: string;
    }
    // oxlint-disable-next-line typescript/consistent-type-definitions
    interface TypeBackground {
        /** The user's message bubbles. */
        user: string;
    }
}

/** The color of the foreground laid over the background at the given opacity, as an opaque color. */
const blend = (foreground: string, background: string, opacity: number): string => {
    const top = decomposeColor(foreground).values;
    const bottom = decomposeColor(background).values;
    const channel = (i: number) => Math.round(bottom[i]! + (top[i]! - bottom[i]!) * opacity);
    return recomposeColor({type: "rgb", values: [channel(0), channel(1), channel(2)]});
};

/**
 * Mui's defaults for the icon and disabled colors are translucent white or black. Lucide icons are several stroked
 * shapes, so where two overlap a translucent color paints twice and shows as a blotch; opaque colors of the same
 * appearance over the page background avoid that. The opacities are Mui's own.
 */
const opaqueActionColors = ({mode, palette: {text, background}}: ThemeDefinition) => ({
    active: blend(text.primary, background.default, mode === "dark" ? 1 : 0.54),
    disabled: blend(text.primary, background.default, mode === "dark" ? 0.3 : 0.26)
});

/** The Mui theme for a definition from the theme table: its colors, font and radius on top of the app's fixed styling. */
export const createMuiTheme = (definition: ThemeDefinition): Theme => {
    const {mode, palette, typography, shape} = definition;
    const fontWeight = typography?.fontWeight ?? 400;
    const fontSize = typography?.fontSize ?? 14;
    // Line heights leave the same room over the text at every size, a little less as the text gets smaller.
    const text = (size: number, leading: number) => ({fontSize: size, lineHeight: (size + leading) / size});
    // The variable Segoe on Windows 11, since the static Segoe UI has no medium weight.
    const fontFamily = typography?.fontFamily ?? '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
    const headingFontFamily = typography?.headingFontFamily ?? fontFamily;
    return createTheme({
        palette: {
            mode,
            ...palette,
            background: {...palette.background, user: palette.background.user ?? palette.background.default},
            action: opaqueActionColors(definition)
        },
        shape: {borderRadius: shape?.borderRadius ?? 6},
        typography: {
            fontFamily,
            fontSize,
            fontWeightRegular: fontWeight,
            fontWeightMedium: fontWeight + 100,
            fontWeightBold: fontWeight + 300,
            h1: {fontFamily: headingFontFamily, fontSize: 32, fontWeight: 700, lineHeight: 40 / 32},
            h2: {fontFamily: headingFontFamily, fontSize: 24, fontWeight: 600, lineHeight: 32 / 24},
            h3: {fontFamily: headingFontFamily, fontSize: 18, fontWeight: 600, lineHeight: 26 / 18},
            h6: {fontFamily: headingFontFamily},
            body1: text(fontSize, 6),
            body2: text(fontSize - 1, 5),
            caption: text(fontSize - 2, 4),
            button: {
                ...text(fontSize, 6),
                fontWeight: fontWeight + 100,
                textTransform: "none",
                whiteSpace: "nowrap"
            }
        },
        components: {
            MuiAlert: {
                defaultProps: {
                    iconMapping: {
                        success: <CircleCheckIcon fontSize="inherit" />,
                        info: <InfoIcon fontSize="inherit" />,
                        warning: <TriangleAlertIcon fontSize="inherit" />,
                        error: <CircleAlertIcon fontSize="inherit" />
                    }
                },
                // Mui's dark standard alerts darken the severity color by 90%, which is nearly black on a warm dark
                // background like Umber's. A translucent tint of the severity color keeps the background's hue.
                styleOverrides: {
                    root: ({theme}) =>
                        theme.palette.mode === "dark"
                            ? Object.fromEntries(
                                  (["success", "info", "warning", "error"] as const).map(severity => [
                                      `&.MuiAlert-standard.MuiAlert-color${severity.charAt(0).toUpperCase()}${severity.slice(1)}`,
                                      {backgroundColor: alpha(theme.palette[severity].main, 0.18)}
                                  ])
                              )
                            : {}
                }
            },
            MuiButton: {
                defaultProps: {
                    disableElevation: true
                }
            },
            MuiButtonBase: {
                // Anything clickable with an href navigates with the router.
                defaultProps: {
                    LinkComponent: MuiWouterLink
                },
                styleOverrides: {
                    root: {
                        userSelect: "none"
                    }
                }
            },
            MuiCardActions: {
                // Lined up with the content's 16px padding instead of Mui's 8px, with the content's bottom padding as
                // the gap above.
                styleOverrides: {
                    root: ({theme}) => ({
                        padding: theme.spacing(0, 2, 2)
                    })
                }
            },
            MuiCardContent: {
                styleOverrides: {
                    root: {
                        "&:last-child": {
                            paddingBottom: 16
                        }
                    }
                }
            },
            MuiCssBaseline: {
                // The app fills the window, with the root a column for the page to grow in.
                styleOverrides: {
                    "html, body, #root": {
                        height: "100%"
                    },
                    "#root": {
                        display: "flex",
                        flexDirection: "column"
                    },
                    a: {
                        WebkitUserDrag: "none"
                    }
                }
            },
            MuiDialog: {
                defaultProps: {
                    fullWidth: true
                }
            },
            MuiDialogActions: {
                styleOverrides: {
                    root: ({theme}) => ({
                        padding: theme.spacing(1, 2, 2)
                    })
                }
            },
            MuiDialogContent: {
                // Mui drops the top padding after a title, which clips the floating label of a field on the first row.
                styleOverrides: {
                    root: {
                        ".MuiDialogTitle-root + &": {
                            paddingTop: 8
                        }
                    }
                }
            },
            MuiIconButton: {
                styleOverrides: {
                    sizeSmall: {
                        padding: 6,
                        fontSize: 16
                        // "& .MuiSvgIcon-root": {
                        //     strokeWidth: 2.2
                        // }
                    },
                    sizeMedium: {
                        fontSize: 24
                    },
                    sizeLarge: {
                        padding: 8,
                        fontSize: 32
                        // "& .MuiSvgIcon-root": {
                        //     strokeWidth: 1.6
                        // }
                    }
                }
            },
            MuiLink: {
                defaultProps: {
                    component: MuiWouterLink,
                    underline: "hover"
                }
            },
            MuiListItemIcon: {
                styleOverrides: {
                    root: {
                        minWidth: 36
                    }
                }
            },
            MuiMenu: {
                defaultProps: {
                    transitionDuration: 0
                }
            },
            MuiMenuItem: {
                // Menu items with an href navigate, see MenuItemRoot.
                defaultProps: {
                    component: MenuItemRoot
                }
            },
            MuiOutlinedInput: {
                // The 14px text padding stays in front of an adornment, but a small icon in a small field has 10px
                // above and below, so an icon-only adornment gets the same at its side. Text adornments keep the 14.
                styleOverrides: {
                    root: {
                        "&.MuiInputBase-sizeSmall:has(> .MuiInputAdornment-positionStart > .MuiSvgIcon-root)": {
                            paddingLeft: 10
                        },
                        "&.MuiInputBase-sizeSmall:has(> .MuiInputAdornment-positionEnd > .MuiSvgIcon-root)": {
                            paddingRight: 10
                        },
                        // A small icon button has 6px of its own around the icon.
                        "&.MuiInputBase-sizeSmall:has(> .MuiInputAdornment-positionEnd > .MuiIconButton-sizeSmall)": {
                            paddingRight: 4
                        }
                    }
                }
            },
            MuiPaper: {
                // Flat bordered surfaces throughout rather than shadows.
                defaultProps: {
                    variant: "outlined"
                }
            },
            MuiStack: {
                // Gaps rather than margins between the children, so a child's own margin is not doubled up.
                defaultProps: {
                    useFlexGap: true
                }
            },
            MuiSvgIcon: {
                // Mui sizes icons in rem scaled by the theme's font size, which would make a 24px icon 25.7px in a 15px
                // theme and push a 40px icon button past the header's height. Lucide is drawn for 24px, so fixed pixels.
                styleOverrides: {
                    fontSizeSmall: {fontSize: 20},
                    fontSizeMedium: {fontSize: 24},
                    fontSizeLarge: {fontSize: 32}
                }
            },
            MuiTextField: {
                defaultProps: {
                    size: "small"
                }
            },
            MuiTooltip: {
                defaultProps: {
                    enterDelay: 500
                }
            },
            MuiTypography: {
                // Labels and controls are not selectable, so a drag over chrome never selects them. Text meant for
                // reading or copying, like messages, opts back in.
                styleOverrides: {
                    root: {
                        userSelect: "none"
                    }
                }
            }
        }
    });
};
