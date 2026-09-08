import {
    Alert,
    Box,
    Button,
    CircularProgress,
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
import {useLocation, useParams} from "wouter";

import {exportCharacterCard, importCharacterCard} from "../characters/characterCard.ts";
import {errorMessage} from "../data/errors.ts";
import {formatDbTimestamp} from "../data/timestamps.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import {EmptyState} from "../ui/EmptyState.tsx";
import {PageHeader} from "../ui/PageHeader.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {DropdownButton} from "../ui/button/DropdownButton.tsx";
import {
    EllipsisVerticalIcon,
    MessageSquareIcon,
    PaletteIcon,
    PencilIcon,
    PlusIcon,
    SettingsIcon
} from "../ui/icons/Icons.tsx";

import {CharacterCreatorDialog} from "./CharacterCreatorDialog.tsx";
import {MemoriesDialog} from "./MemoriesDialog.tsx";
import {PortraitAvatar} from "./PortraitAvatar.tsx";

const sidebarWidth = 280;

const CharacterList = ({selectedId}: {selectedId: string | undefined}) => {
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
                    throw new Error(`${file.name}: ${errorMessage(error)}`);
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

const ConversationList = ({characterId}: {characterId: string}) => {
    const db = useDb("character", "characterLorebook", "conversation", "image", "loreEntry", "lorebook", "message");
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState<string | undefined>(undefined);
    const [showingMemories, setShowingMemories] = useState(false);

    const character = db.findUnique(
        db.query
            .selectFrom("character")
            .leftJoin("image", "image.id", "character.avatarImageId")
            .selectAll("character")
            .select("image.mimeType as avatarMimeType")
            .where("character.id", "=", characterId)
    );
    const conversations = db.findAll(
        db.query
            .selectFrom("conversation")
            .selectAll()
            .where("characterId", "=", characterId)
            .orderBy("createdAt", "desc")
    );
    // Only the messages on each conversation's active branch count, not the swiped-away alternatives. Walking up from
    // the leaf in SQL avoids loading every message of every conversation just to count them.
    const messageCounts = new Map(
        db
            .findAll(
                db.query
                    .withRecursive("path(conversationId, id, parentId)", qb =>
                        qb
                            .selectFrom("conversation")
                            .innerJoin("message", "message.id", "conversation.activeLeafId")
                            .select(["conversation.id as conversationId", "message.id", "message.parentId"])
                            .where("conversation.characterId", "=", characterId)
                            .unionAll(qb =>
                                qb
                                    .selectFrom("path")
                                    .innerJoin("message", "message.id", "path.parentId")
                                    .select(["path.conversationId", "message.id", "message.parentId"])
                            )
                    )
                    .selectFrom("path")
                    .select(["path.conversationId", eb => eb.fn.countAll<number>().as("count")])
                    .groupBy("path.conversationId")
            )
            .map(({conversationId, count}) => [conversationId, count])
    );
    // The card is embedded in the avatar, which only PNG can carry.
    const canExport = character.avatarMimeType === "image/png";

    const exportCard = async () => {
        setExporting(true);
        setExportError(undefined);
        try {
            await window.files.saveFile({
                title: "Export character card",
                filters: [{name: "Character card", extensions: ["png"]}],
                defaultName: `${character.name}.png`,
                data: exportCharacterCard(db, characterId)
            });
        } catch (error) {
            setExportError(errorMessage(error));
        } finally {
            setExporting(false);
        }
    };

    return (
        <>
            <PageHeader
                title={
                    <Box sx={{flexGrow: 1, minWidth: 0}}>
                        <Typography variant="h2" noWrap>
                            {character.name}
                        </Typography>
                        {character.subtitle !== "" && (
                            <Typography variant="caption" color="text.secondary" noWrap sx={{display: "block"}}>
                                {character.subtitle}
                            </Typography>
                        )}
                    </Box>
                }
                avatar={
                    <PortraitAvatar imageId={character.avatarImageId} name={character.name} testId="character-avatar" />
                }
            >
                <DropdownButton
                    icon={<EllipsisVerticalIcon />}
                    align="end"
                    loading={exporting}
                    data-testid="character-menu"
                >
                    <MenuItem onClick={() => setShowingMemories(true)} data-testid="show-memories">
                        Memories
                    </MenuItem>
                    <MenuItem href={`/characters/${characterId}/lore`} data-testid="show-lore">
                        Lore
                    </MenuItem>
                    <MenuItem onClick={() => void exportCard()} disabled={!canExport} data-testid="export-character">
                        {canExport ? "Export character card" : "Export character card (needs a PNG avatar)"}
                    </MenuItem>
                </DropdownButton>
                <Tooltip title="Edit character">
                    <IconButton href={`/characters/${characterId}/edit`} data-testid="edit-character">
                        <PencilIcon />
                    </IconButton>
                </Tooltip>
                <Button
                    variant="contained"
                    startIcon={<PlusIcon />}
                    href={`/characters/${characterId}/new`}
                    data-testid="new-conversation"
                >
                    New conversation
                </Button>
            </PageHeader>
            {exportError && (
                <Alert severity="error" onClose={() => setExportError(undefined)} data-testid="export-error">
                    {exportError}
                </Alert>
            )}
            {showingMemories && (
                <MemoriesDialog
                    characterId={characterId}
                    characterName={character.name}
                    onClose={() => setShowingMemories(false)}
                />
            )}
            {conversations.length === 0 && <EmptyState>No conversations yet.</EmptyState>}
            {conversations.length > 0 && (
                <ScrollArea padding={1} data-testid="conversation-list">
                    <List disablePadding>
                        {conversations.map(conversation => {
                            const count = messageCounts.get(conversation.id) ?? 0;
                            return (
                                <ListItemButton
                                    key={conversation.id}
                                    href={`/conversations/${conversation.id}`}
                                    sx={{borderRadius: 1}}
                                >
                                    <ListItemIcon>
                                        <MessageSquareIcon />
                                    </ListItemIcon>
                                    <ListItemText
                                        primary={conversation.name}
                                        secondary={`${formatDbTimestamp(conversation.createdAt)} · ${count} ${count === 1 ? "message" : "messages"}`}
                                        slotProps={{primary: {noWrap: true}, secondary: {noWrap: true}}}
                                    />
                                </ListItemButton>
                            );
                        })}
                    </List>
                </ScrollArea>
            )}
        </>
    );
};

export const CharactersPage = () => {
    const {characterId} = useParams<{characterId?: string}>();

    return (
        <Stack direction="row" sx={{flexGrow: 1, minHeight: 0}}>
            <CharacterList selectedId={characterId} />
            <Box sx={{display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0}}>
                {!characterId && <EmptyState>Select a character to see its conversations.</EmptyState>}
                {characterId && <ConversationList characterId={characterId} />}
            </Box>
        </Stack>
    );
};
