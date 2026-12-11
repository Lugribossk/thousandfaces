import {Box, Stack, Typography, useTheme} from "@mui/material";
import React, {type ReactNode, useEffect} from "react";
import {useTranslation} from "react-i18next";

import {titleBarHeight} from "../electron/api.ts";

/**
 * The strip along the top of the window in place of the native title bar: drags the window, double-clicks to maximize,
 * and recolors the system's minimize, maximize and close buttons that sit over its trailing end. Anything clickable put
 * in here needs `WebkitAppRegion: "no-drag"`, or the click starts a drag instead.
 */
export const TitleBar: React.FunctionComponent<{
    /** Shown after the app name, e.g. a status that matters on every page. */
    children?: ReactNode;
}> = ({children}) => {
    const {palette} = useTheme();
    const {t} = useTranslation();
    const version = window.appWindow.version;
    const appName = t("app.name");
    useEffect(() => {
        window.appWindow.setTitleBarColors({color: palette.background.default, symbolColor: palette.text.primary});
    }, [palette.background.default, palette.text.primary]);

    return (
        <Box
            sx={{
                // The system paints its buttons over the whole overlay height, so the border sits one pixel below that
                // to stay visible under them.
                height: `calc(env(titlebar-area-height, ${titleBarHeight}px) + 1px)`,
                flexShrink: 0,
                // Gives the sidebar's border a line to end at instead of stopping in the open.
                borderBottom: 1,
                borderColor: "divider",
                userSelect: "none",
                WebkitAppRegion: "drag"
            }}
            data-testid="title-bar"
        >
            {/* Chromium reports the part not covered by the buttons in these variables, which are unset in a plain
                browser, so the fallbacks span the whole width. */}
            <Stack
                direction="row"
                spacing={2}
                sx={{
                    height: `env(titlebar-area-height, ${titleBarHeight}px)`,
                    width: "env(titlebar-area-width, 100%)",
                    ml: "env(titlebar-area-x, 0px)",
                    alignItems: "center",
                    px: 2
                }}
            >
                <Typography variant="caption" noWrap sx={{flexShrink: 0}}>
                    {version ? `${appName} v${version}` : appName}
                </Typography>
                {children}
            </Stack>
        </Box>
    );
};
