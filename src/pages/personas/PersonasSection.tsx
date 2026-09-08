import {Button, IconButton, List, ListItemButton, ListItemIcon, ListItemText, Tooltip} from "@mui/material";
import type {Selectable} from "kysely";

import {useDb} from "../../db/DatabaseProvider.ts";
import type {Persona} from "../../db/schema.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {PlusIcon, Trash2Icon} from "../../ui/icons/Icons.tsx";
import {PortraitAvatar} from "../PortraitAvatar.tsx";

/**
 * The settings category with the personas the user can play. Each new conversation picks one and copies its
 * description into its prompt.
 */
export const PersonasSection = () => {
    const db = useDb("image", "persona");
    const personas = db.findAll(db.query.selectFrom("persona").selectAll().orderBy("createdAt"));

    // Conversations that used the persona keep going under the fallback name; the image goes with the row.
    const remove = (persona: Selectable<Persona>) => {
        using tx = db.transaction();
        db.run(db.query.deleteFrom("persona").where("id", "=", persona.id));
        if (persona.avatarImageId !== null) {
            db.run(db.query.deleteFrom("image").where("id", "=", persona.avatarImageId));
        }
        tx.commit();
    };

    return (
        <>
            <PageHeader title="Personas" variant="h3">
                <Button
                    variant="outlined"
                    startIcon={<PlusIcon />}
                    href="/settings/personas/new"
                    data-testid="add-persona"
                >
                    Add
                </Button>
            </PageHeader>
            <ScrollArea padding={1} data-testid="persona-list">
                <List disablePadding>
                    {personas.map(persona => (
                        <ListItemButton
                            key={persona.id}
                            href={`/settings/personas/${persona.id}/edit`}
                            sx={{borderRadius: 1, py: 1}}
                            data-testid="persona"
                        >
                            <ListItemIcon sx={{minWidth: 52}}>
                                <PortraitAvatar imageId={persona.avatarImageId} name={persona.name} size={40} />
                            </ListItemIcon>
                            <ListItemText
                                primary={persona.name}
                                secondary={persona.description || "No description"}
                                slotProps={{primary: {noWrap: true}, secondary: {noWrap: true}}}
                            />
                            <Tooltip
                                title={personas.length > 1 ? "Delete persona" : "The last persona cannot be deleted"}
                            >
                                <span>
                                    <IconButton
                                        onClick={event => {
                                            // Stays out of the row's navigation to the edit page.
                                            event.preventDefault();
                                            event.stopPropagation();
                                            remove(persona);
                                        }}
                                        disabled={personas.length === 1}
                                        data-testid="delete-persona"
                                    >
                                        <Trash2Icon />
                                    </IconButton>
                                </span>
                            </Tooltip>
                        </ListItemButton>
                    ))}
                </List>
            </ScrollArea>
        </>
    );
};
