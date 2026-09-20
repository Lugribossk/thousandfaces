import {List, ListItemButton, ListItemIcon, ListItemText} from "@mui/material";
import React, {type ReactNode} from "react";

/** The list of rows in a SidebarLayout's sidebar, spaced apart so a selected row reads as its own rounded tab. */
export const NavList: React.FunctionComponent<{children: ReactNode}> = ({children}) => (
    <List disablePadding sx={{display: "flex", flexDirection: "column", gap: 0.5}}>
        {children}
    </List>
);

/** A row in a NavList, which navigates with an href or does something else with an onClick. */
export const NavItem: React.FunctionComponent<{
    label: string;
    /** Shown before the label. */
    icon?: ReactNode;
    selected?: boolean;
    href?: string;
    onClick?: () => void;
    /** Shown at the trailing edge, e.g. a token count. */
    children?: ReactNode;
    testId?: string;
}> = ({label, icon, selected, href, onClick, children, testId}) => {
    const content = (
        <>
            {icon && <ListItemIcon>{icon}</ListItemIcon>}
            <ListItemText primary={label} slotProps={{primary: {noWrap: true}}} />
            {children}
        </>
    );
    // Mui types the href as a string rather than an optional, so the two go in separate elements.
    if (href) {
        return (
            <ListItemButton href={href} selected={selected} sx={{borderRadius: 1}} data-testid={testId}>
                {content}
            </ListItemButton>
        );
    }
    return (
        <ListItemButton onClick={onClick} selected={selected} sx={{borderRadius: 1}} data-testid={testId}>
            {content}
        </ListItemButton>
    );
};
