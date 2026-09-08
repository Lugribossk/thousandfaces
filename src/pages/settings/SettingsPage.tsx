import {List, ListItemButton, ListItemIcon, ListItemText, Stack} from "@mui/material";
import {Redirect, useParams} from "wouter";

import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {PaletteIcon, PlugIcon, SlidersHorizontalIcon, UsersIcon} from "../../ui/icons/Icons.tsx";
import {PersonasSection} from "../personas/PersonasSection.tsx";
import {ThemesSection} from "../themes/ThemesSection.tsx";

import {ConnectionsSection} from "./ConnectionsSection.tsx";
import {ModelProfilesSection} from "./ModelProfilesSection.tsx";

const sidebarWidth = 220;

/** Where /settings without a category lands, and where an unknown one is sent. */
const defaultCategory = "connections";

/** The categories in sidebar order. Each renders its own header with the actions belonging to it. */
const categories = [
    {id: defaultCategory, name: "Connections", icon: <PlugIcon />, Content: ConnectionsSection},
    {id: "model-profiles", name: "Model profiles", icon: <SlidersHorizontalIcon />, Content: ModelProfilesSection},
    {id: "personas", name: "Personas", icon: <UsersIcon />, Content: PersonasSection},
    {id: "themes", name: "Themes", icon: <PaletteIcon />, Content: ThemesSection}
];

/** Everything that is configured, laid out like the characters page: a sidebar of categories beside the selected one. */
export const SettingsPage = () => {
    const {category} = useParams<{category: string}>();
    const active = categories.find(entry => entry.id === category);

    if (!active) {
        return <Redirect to={`/settings/${defaultCategory}`} replace />;
    }

    return (
        <Stack direction="row" sx={{flexGrow: 1, minHeight: 0}}>
            <Stack
                sx={{width: sidebarWidth, flexShrink: 0, borderRight: 1, borderColor: "divider"}}
                data-testid="settings-sidebar"
            >
                <PageHeader title="Settings" backTo="/" variant="h3" />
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
                                <ListItemText primary={entry.name} slotProps={{primary: {noWrap: true}}} />
                            </ListItemButton>
                        ))}
                    </List>
                </ScrollArea>
            </Stack>
            <Stack sx={{flexGrow: 1, minWidth: 0}}>
                <active.Content />
            </Stack>
        </Stack>
    );
};
