import {Box, List, ListItemButton, ListItemIcon, ListItemText} from "@mui/material";
import type {ReactNode} from "react";

import {ScrollArea} from "../ui/ScrollArea.tsx";
import {SidebarLayout} from "../ui/SidebarLayout.tsx";
import {BookOpenIcon, MessagesSquareIcon, SettingsIcon, UsersIcon, VenetianMaskIcon} from "../ui/icons/Icons.tsx";

/** The top-level collections in sidebar order. */
const sections = [
    {id: "characters", name: "Characters", icon: <UsersIcon />, href: "/"},
    {id: "conversations", name: "Conversations", icon: <MessagesSquareIcon />, href: "/conversations"},
    {id: "lorebooks", name: "Lorebooks", icon: <BookOpenIcon />, href: "/lorebooks"},
    {id: "personas", name: "Personas", icon: <VenetianMaskIcon />, href: "/personas"}
] as const;

type LibraryLayoutProps = {
    active: (typeof sections)[number]["id"];
    /** The main column: its own header and content. */
    children: ReactNode;
};

/**
 * The top-level pages: a sidebar switching between what the app keeps, with settings at the bottom since the settings
 * page has a sidebar of its own and would not fit as a section here.
 */
export const LibraryLayout = ({active, children}: LibraryLayoutProps) => (
    <SidebarLayout
        title="Thousand Faces"
        sidebarTestId="library-sidebar"
        sidebar={
            <ScrollArea padding={1}>
                <List disablePadding sx={{display: "flex", flexDirection: "column", gap: 0.5}}>
                    {sections.map(section => (
                        <ListItemButton
                            key={section.id}
                            href={section.href}
                            selected={section.id === active}
                            sx={{borderRadius: 1}}
                            data-testid={`library-${section.id}`}
                        >
                            <ListItemIcon sx={{minWidth: 36}}>{section.icon}</ListItemIcon>
                            <ListItemText primary={section.name} slotProps={{primary: {noWrap: true}}} />
                        </ListItemButton>
                    ))}
                </List>
                <Box sx={{flexGrow: 1}} />
                {/* The list keeps the button from growing into the free space, which it would as a flex child. */}
                <List disablePadding>
                    <ListItemButton href="/settings" sx={{borderRadius: 1}} data-testid="settings">
                        <ListItemIcon sx={{minWidth: 36}}>
                            <SettingsIcon />
                        </ListItemIcon>
                        <ListItemText primary="Settings" slotProps={{primary: {noWrap: true}}} />
                    </ListItemButton>
                </List>
            </ScrollArea>
        }
    >
        {children}
    </SidebarLayout>
);
