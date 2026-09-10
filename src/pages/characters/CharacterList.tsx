import {
    Alert,
    Avatar,
    Box,
    Button,
    Card,
    CardActionArea,
    CardContent,
    MenuItem,
    Stack,
    Typography
} from "@mui/material";
import {type DragEvent, useState} from "react";
import {useLocation} from "wouter";

import {importCharacterCard} from "../../characters/characterCard.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/DatabaseProvider.ts";
import {StoredImage} from "../../images/StoredImage.tsx";
import {EmptyState} from "../../ui/EmptyState.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {PlusIcon, SettingsIcon} from "../../ui/icons/Icons.tsx";

import {CharacterCreatorDialog} from "./CharacterCreatorDialog.tsx";

/** The narrowest a card gets; the grid fits as many as the width allows and stretches them evenly. */
const cardWidth = 180;

/**
 * A character as a portrait plate with the name under it. The plate is always 2:3 and the text always two lines, so the
 * cards line up whatever the images' proportions, with wider images cropped to the middle and taller ones to the top.
 */
const CharacterCard = ({
    character
}: {
    character: {id: string; name: string; subtitle: string; avatarImageId: string | null};
}) => (
    <Card>
        <CardActionArea href={`/characters/${character.id}`} data-testid="character-card">
            <Box sx={{aspectRatio: "2 / 3", display: "flex"}}>
                {character.avatarImageId !== null && (
                    <StoredImage imageId={character.avatarImageId} width="100%" height="100%" align="top" />
                )}
                {character.avatarImageId === null && (
                    <Avatar
                        variant="square"
                        sx={{width: "100%", height: "100%", fontSize: "4rem", bgcolor: "primary.main"}}
                    >
                        {character.name.trim().charAt(0).toUpperCase()}
                    </Avatar>
                )}
            </Box>
            <CardContent sx={{py: 1.5}}>
                <Typography variant="subtitle1" noWrap sx={{lineHeight: 1.3}}>
                    {character.name}
                </Typography>
                {/* Kept as a line even when empty, so the cards stay the same height. */}
                <Typography variant="body2" color="text.secondary" noWrap>
                    {character.subtitle.trim() === "" ? " " : character.subtitle}
                </Typography>
            </CardContent>
        </CardActionArea>
    </Card>
);

/** Every character, where new ones are created, suggested or imported by picking or dropping cards. */
export const CharacterList = () => {
    const db = useDb("character", "characterLorebook", "image", "loreEntry", "lorebook");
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
        if (lastId && files.length === 1) {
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
            sx={{flexGrow: 1, minHeight: 0, position: "relative"}}
            data-testid="characters-page"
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
                <Button variant="outlined" startIcon={<SettingsIcon />} href="/settings" data-testid="settings">
                    Settings
                </Button>
                <DropdownButton label="Add character" startIcon={<PlusIcon />} align="end" data-testid="add-character">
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
                <ScrollArea padding={2} data-testid="character-list">
                    <Box
                        sx={{
                            display: "grid",
                            gridTemplateColumns: `repeat(auto-fill, minmax(${cardWidth}px, 1fr))`,
                            gap: 2
                        }}
                    >
                        {characters.map(character => (
                            <CharacterCard key={character.id} character={character} />
                        ))}
                    </Box>
                </ScrollArea>
            )}
        </Stack>
    );
};
