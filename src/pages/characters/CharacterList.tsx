import {
    Alert,
    IconButton,
    List,
    ListItemButton,
    ListItemIcon,
    ListItemText,
    MenuItem,
    Stack,
    Tooltip,
    Typography
} from "@mui/material";
import {type DragEvent, useState} from "react";
import {useLocation} from "wouter";

import {importCharacterCard} from "../../characters/characterCard.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/DatabaseProvider.ts";
import {EmptyState} from "../../ui/EmptyState.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {PlusIcon, SettingsIcon} from "../../ui/icons/Icons.tsx";
import {PortraitAvatar} from "../PortraitAvatar.tsx";

import {CharacterCreatorDialog} from "./CharacterCreatorDialog.tsx";

const sidebarWidth = 280;

/** The sidebar with every character, where new ones are created, suggested or imported by picking or dropping cards. */
export const CharacterList = ({selectedId}: {selectedId: string | undefined}) => {
    const db = useDb("character", "image");
    const [, navigate] = useLocation();
    const [importError, setImportError] = useState<string | undefined>(undefined);
    const [dropping, setDropping] = useState(false);
    const [suggesting, setSuggesting] = useState(false);

    const characters = db.findAll(db.query.selectFrom("character").selectAll().orderBy("name"));

    /** Imports the cards and opens the last one. A bad file stops there, with the ones before it already imported. */
    const importCards = (files: {name: string; data: Uint8Array}[]) => {
        setImportError(undefined);
        let lastId: string | undefined;
        try {
            for (const file of files) {
                try {
                    lastId = importCharacterCard(db, file.data, file.name);
                } catch (error) {
                    throw new Error(`${file.name}: ${errorMessage(error)}`, {cause: error});
                }
            }
        } catch (error) {
            setImportError(errorMessage(error));
        }
        if (lastId) {
            navigate(`/characters/${lastId}`);
        }
    };

    const importCard = async () => {
        const file = await window.files.openFile({
            title: "Import a character card",
            filters: [{name: "Character cards", extensions: ["png", "json"]}]
        });
        if (file) {
            importCards([file]);
        }
    };

    const hasFiles = (event: DragEvent<HTMLElement>) => event.dataTransfer.types.includes("Files");
    const onDrop = async (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        setDropping(false);
        const files = await Promise.all(
            Array.from(event.dataTransfer.files).map(async file => ({
                name: file.name,
                data: new Uint8Array(await file.arrayBuffer())
            }))
        );
        importCards(files);
    };

    return (
        <Stack
            onDragOver={event => {
                if (hasFiles(event)) {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "copy";
                    setDropping(true);
                }
            }}
            // Leaving for a child element fires this too, so only a leave to outside the list ends the highlight.
            onDragLeave={event => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    setDropping(false);
                }
            }}
            onDrop={event => void onDrop(event)}
            sx={{
                width: sidebarWidth,
                flexShrink: 0,
                borderRight: 1,
                borderColor: "divider",
                position: "relative"
            }}
            data-testid="character-sidebar"
        >
            {dropping && (
                <Stack
                    sx={{
                        position: "absolute",
                        inset: 0,
                        zIndex: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        bgcolor: "background.default",
                        opacity: 0.9,
                        outline: 2,
                        outlineStyle: "solid",
                        outlineColor: "primary.main",
                        outlineOffset: -2,
                        pointerEvents: "none"
                    }}
                    data-testid="drop-hint"
                >
                    <Typography color="primary">Drop character cards to import</Typography>
                </Stack>
            )}
            <PageHeader title="Characters" variant="h3">
                <Tooltip title="Settings">
                    <IconButton href="/settings" data-testid="settings">
                        <SettingsIcon />
                    </IconButton>
                </Tooltip>
                <DropdownButton icon={<PlusIcon />} align="end" data-testid="add-character">
                    <MenuItem href="/characters/new" data-testid="new-character">
                        New character
                    </MenuItem>
                    <MenuItem onClick={() => setSuggesting(true)} data-testid="suggest-character">
                        Suggest character
                    </MenuItem>
                    <MenuItem onClick={() => void importCard()} data-testid="import-character">
                        Import character card
                    </MenuItem>
                </DropdownButton>
            </PageHeader>
            {suggesting && (
                <CharacterCreatorDialog
                    onUse={suggestion => {
                        // Created right away like an imported card, with the edit page one click away.
                        const {id} = db.run(
                            db.query
                                .insertInto("character")
                                .values({...suggestion, greetings: JSON.stringify(suggestion.greetings)})
                                .returning("id")
                        );
                        setSuggesting(false);
                        navigate(`/characters/${id}`);
                    }}
                    onClose={() => setSuggesting(false)}
                />
            )}
            {importError && (
                <Alert severity="error" onClose={() => setImportError(undefined)} data-testid="import-error">
                    {importError}
                </Alert>
            )}
            {characters.length === 0 && <EmptyState>No characters yet.</EmptyState>}
            {characters.length > 0 && (
                <ScrollArea padding={1} data-testid="character-list">
                    <List disablePadding sx={{display: "flex", flexDirection: "column", gap: 0.5}}>
                        {characters.map(character => (
                            <ListItemButton
                                key={character.id}
                                href={`/characters/${character.id}`}
                                selected={character.id === selectedId}
                                sx={{borderRadius: 1, py: 1}}
                            >
                                <ListItemIcon sx={{minWidth: 52}}>
                                    <PortraitAvatar imageId={character.avatarImageId} name={character.name} size={40} />
                                </ListItemIcon>
                                <ListItemText
                                    primary={character.name}
                                    secondary={character.subtitle || undefined}
                                    slotProps={{primary: {noWrap: true}, secondary: {noWrap: true}}}
                                />
                            </ListItemButton>
                        ))}
                    </List>
                </ScrollArea>
            )}
        </Stack>
    );
};
