import {Box} from "@mui/material";
import React, {type ReactNode} from "react";
import {useTranslation} from "react-i18next";

import {NavItem, NavList} from "../ui/NavList.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {SidebarLayout} from "../ui/SidebarLayout.tsx";
import {BookOpenIcon, MessagesSquareIcon, SettingsIcon, UsersIcon, VenetianMaskIcon} from "../ui/icons/Icons.tsx";

/** The top-level collections in sidebar order. */
const sections = [
    {id: "characters", icon: <UsersIcon />, href: "/"},
    {id: "conversations", icon: <MessagesSquareIcon />, href: "/conversations"},
    {id: "lorebooks", icon: <BookOpenIcon />, href: "/lorebooks"},
    {id: "personas", icon: <VenetianMaskIcon />, href: "/personas"}
] as const;

/**
 * The top-level pages: a sidebar switching between what the app keeps, with settings at the bottom since the settings
 * page has a sidebar of its own and would not fit as a section here.
 */
export const LibraryLayout: React.FunctionComponent<{
    active: (typeof sections)[number]["id"];
    /** The main column: its own header and content. */
    children: ReactNode;
}> = ({active, children}) => {
    const {t} = useTranslation();
    return (
        <SidebarLayout
            title={t("app.name")}
            sidebarTestId="library-sidebar"
            sidebar={
                <ScrollArea padding={1}>
                    <NavList>
                        {sections.map(section => (
                            <NavItem
                                key={section.id}
                                label={t(`nav.${section.id}`)}
                                icon={section.icon}
                                href={section.href}
                                selected={section.id === active}
                                testId={`library-${section.id}`}
                            />
                        ))}
                    </NavList>
                    <Box sx={{flexGrow: 1}} />
                    {/* The list keeps the button from growing into the free space, which it would as a flex child. */}
                    <NavList>
                        <NavItem label={t("nav.settings")} icon={<SettingsIcon />} href="/settings" testId="settings" />
                    </NavList>
                </ScrollArea>
            }
        >
            {children}
        </SidebarLayout>
    );
};
