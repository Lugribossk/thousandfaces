import type {LinkProps as MuiLinkProps} from "@mui/material";
import type {FunctionComponent} from "react";
import {Link as WouterLink} from "wouter";

// Lets every Mui component with an href take hrefState too, which ButtonBase and Link pass through to the link component.
// It becomes the history state of the entry the link creates, for the target page to read with useHistoryState.
declare module "@mui/material" {
    // oxlint-disable-next-line typescript/consistent-type-definitions
    interface LinkOwnProps {
        hrefState?: unknown;
    }
    // oxlint-disable-next-line typescript/consistent-type-definitions
    interface ButtonBaseOwnProps {
        hrefState?: unknown;
    }
}

/**
 * Configured in the Mui theme as the link component. It is then used components are given an href, so a Button,
 * IconButton, MenuItem or ListItemButton with `href="/settings"` navigates with the router, with `hrefState` becoming
 * the history state. Not for direct use. External links open outside the app, which main turns into the system browser.
 */
export const MuiWouterLink: FunctionComponent<MuiLinkProps> = ({ref, href, hrefState, ...rest}) => {
    if (!href) {
        throw new Error("A link must have an href");
    }
    if (href.startsWith("http:") || href.startsWith("https:")) {
        return <a ref={ref} href={href} target="_blank" rel="noopener noreferrer" {...rest} />;
    }
    return <WouterLink ref={ref} href={href} state={hrefState} {...(rest as object)} />;
};

/**
 * The root of every MenuItem. Mui renders menu items as list items and, unlike buttons, does not swap in the link
 * component for an href by itself, so this does: a MenuItem with `href="/settings"` navigates like the rest.
 */
export const MenuItemRoot: FunctionComponent<{href?: string} & Record<string, unknown>> = ({href, ...rest}) =>
    href ? <MuiWouterLink href={href} {...rest} /> : <li {...rest} />;
