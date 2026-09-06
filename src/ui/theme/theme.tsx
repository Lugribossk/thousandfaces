import {createTheme, type PaletteMode, type Theme, type ThemeOptions} from "@mui/material";

import {CircleAlertIcon, CircleCheckIcon, InfoIcon, TriangleAlertIcon} from "../icons/Icons.tsx";

import {MuiWouterLink} from "./MuiWouterLink.tsx";

// The app's extra palette entry, typed into Mui's theme. Merging into it only works with an interface.
declare module "@mui/material/styles" {
    // oxlint-disable-next-line typescript/consistent-type-definitions
    interface TypeText {
        /** Spoken lines in roleplay messages, set apart from the narration around them. */
        dialogue: string;
        /** Actions in roleplay messages, the text between asterisks. */
        action: string;
    }
}

export type ColorSchemeMode = PaletteMode;

const palettes: Record<ColorSchemeMode, ThemeOptions["palette"]> = {
    dark: {
        mode: "dark",
        primary: {main: "#3b82f6", light: "#60a5fa", dark: "#2563eb", contrastText: "#ffffff"},
        success: {main: "#4ade80", light: "#86efac", dark: "#22c55e", contrastText: "#000000"},
        info: {main: "#60a5fa", light: "#93c5fd", dark: "#3b82f6", contrastText: "#000000"},
        warning: {main: "#fbbf24", light: "#fcd34d", dark: "#f59e0b", contrastText: "#000000"},
        error: {main: "#f87171", light: "#fca5a5", dark: "#ef4444", contrastText: "#ffffff"},
        text: {primary: "#e5e5e5", secondary: "#a1a1aa", dialogue: "#f2c179", action: "#b8a9e6"},
        background: {default: "#1a1a1a", paper: "#242428"},
        divider: "#3a3a40"
    },
    light: {
        mode: "light",
        primary: {main: "#2563eb", light: "#3b82f6", dark: "#1d4ed8", contrastText: "#ffffff"},
        success: {main: "#16a34a", light: "#22c55e", dark: "#15803d", contrastText: "#ffffff"},
        info: {main: "#0284c7", light: "#0ea5e9", dark: "#0369a1", contrastText: "#ffffff"},
        warning: {main: "#d97706", light: "#f59e0b", dark: "#b45309", contrastText: "#ffffff"},
        error: {main: "#dc2626", light: "#ef4444", dark: "#b91c1c", contrastText: "#ffffff"},
        text: {primary: "#18181b", secondary: "#71717a", dialogue: "#9a5b00", action: "#6b4fbb"},
        background: {default: "#f4f4f5", paper: "#ffffff"},
        divider: "#d4d4d8"
    }
};

const buildTheme = (mode: ColorSchemeMode): Theme =>
    createTheme({
        palette: palettes[mode],
        shape: {borderRadius: 6},
        typography: {
            // The variable Segoe on Windows 11, since the static Segoe UI has no medium weight.
            fontFamily: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
            fontSize: 14,
            h1: {fontSize: 32, fontWeight: 700, lineHeight: 40 / 32},
            h2: {fontSize: 24, fontWeight: 600, lineHeight: 32 / 24},
            h3: {fontSize: 18, fontWeight: 600, lineHeight: 26 / 18},
            body1: {fontSize: 14, lineHeight: 20 / 14},
            body2: {fontSize: 13, lineHeight: 18 / 13},
            caption: {fontSize: 12, lineHeight: 16 / 12},
            button: {fontSize: 14, fontWeight: 500, lineHeight: 20 / 14, textTransform: "none"}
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
                // Lucide's strokes are drawn for 24px, so they thicken a little when small and thin out when large.
                // styleOverrides: {
                //     fontSizeSmall: {
                //         strokeWidth: 2.2
                //     },
                //     fontSizeLarge: {
                //         strokeWidth: 1.6
                //     }
                // }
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

export const themes: Record<ColorSchemeMode, Theme> = {
    dark: buildTheme("dark"),
    light: buildTheme("light")
};
