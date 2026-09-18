import {List, ListItemButton, ListItemIcon, ListItemText} from "@mui/material";
import React from "react";
import {useTranslation} from "react-i18next";
import {Redirect, useParams} from "wouter";

import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {SidebarLayout} from "../../ui/SidebarLayout.tsx";
import {
    DatabaseIcon,
    InfoIcon,
    LanguagesIcon,
    PaletteIcon,
    PlugIcon,
    SlidersHorizontalIcon
} from "../../ui/icons/Icons.tsx";
import {ThemesSection} from "../themes/ThemesSection.tsx";

import {AboutSection} from "./AboutSection.tsx";
import {ConnectionsSection} from "./ConnectionsSection.tsx";
import {DataSection} from "./DataSection.tsx";
import {LanguageSection} from "./LanguageSection.tsx";
import {ModelProfilesSection} from "./ModelProfilesSection.tsx";

/** Where /settings without a category lands, and where an unknown one is sent. */
const defaultCategory = "connections";

/** The categories in sidebar order, named by their id. Each renders its own header with the actions belonging to it. */
const categories = [
    {id: defaultCategory, icon: <PlugIcon />, Content: ConnectionsSection},
    {id: "language", icon: <LanguagesIcon />, Content: LanguageSection},
    {id: "model-profiles", icon: <SlidersHorizontalIcon />, Content: ModelProfilesSection},
    {id: "themes", icon: <PaletteIcon />, Content: ThemesSection},
    {id: "data", icon: <DatabaseIcon />, Content: DataSection},
    {id: "about", icon: <InfoIcon />, Content: AboutSection}
] as const;

/** Everything that is configured: a sidebar of categories beside the selected one. */
export const SettingsPage: React.FunctionComponent = () => {
    const {category} = useParams<{category: string}>();
    const {t} = useTranslation();
    const active = categories.find(entry => entry.id === category);

    if (!active) {
        return <Redirect to={`/settings/${defaultCategory}`} replace />;
    }

    return (
        <SidebarLayout
            title={t("nav.settings")}
            backTo="/"
            sidebarTestId="settings-sidebar"
            sidebar={
                <ScrollArea padding={1}>
                    <List disablePadding sx={{display: "flex", flexDirection: "column", gap: 0.5}}>
                        {categories.map(entry => (
                            <ListItemButton
                                key={entry.id}
                                href={`/settings/${entry.id}`}
                                selected={entry.id === active.id}
                                sx={{borderRadius: 1}}
                                data-testid={`settings-${entry.id}`}
                            >
                                <ListItemIcon sx={{minWidth: 36}}>{entry.icon}</ListItemIcon>
                                <ListItemText
                                    primary={t(`settings.categories.${entry.id}`)}
                                    slotProps={{primary: {noWrap: true}}}
                                />
                            </ListItemButton>
                        ))}
                    </List>
                </ScrollArea>
            }
        >
            <active.Content />
        </SidebarLayout>
    );
};
