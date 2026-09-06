import type {LinkProps as MuiLinkProps} from "@mui/material";
import type {FunctionComponent} from "react";
import {Link as WouterLink} from "wouter";

/**
 * Configured in the theme as the link component of Mui's Link and of every ButtonBase given an href, so a Button,
 * IconButton, MenuItem or ListItemButton with `href="/settings"` navigates with the router. Not for direct use.
 * External links open outside the app, which main turns into the system browser.
 */
export const MuiWouterLink: FunctionComponent<MuiLinkProps> = ({ref, href, ...rest}) => {
    if (!href) {
        throw new Error("A link must have an href");
    }
    if (href.startsWith("http:") || href.startsWith("https:")) {
        return <a ref={ref} href={href} target="_blank" rel="noopener noreferrer" {...rest} />;
    }
    return <WouterLink ref={ref} href={href} {...(rest as object)} />;
};

/**
 * The root of every MenuItem. Mui renders menu items as list items and, unlike buttons, does not swap in the link
 * component for an href by itself, so this does: a MenuItem with `href="/settings"` navigates like the rest.
 */
export const MenuItemRoot: FunctionComponent<{href?: string} & Record<string, unknown>> = ({href, ...rest}) =>
    href ? <MuiWouterLink href={href} {...(rest as object)} /> : <li {...(rest as object)} />;
