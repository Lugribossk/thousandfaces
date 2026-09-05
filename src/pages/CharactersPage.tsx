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
import {useState} from "react";
import {useLocation, useParams} from "wouter";

import {exportCharacterCard, importCharacterCard} from "../characters/characterCard.ts";
import {formatDbTimestamp} from "../data/timestamps.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {DropdownButton} from "../ui/button/DropdownButton.tsx";
import {DownloadIcon, MessageSquareIcon, PaletteIcon, PencilIcon, PlusIcon, SettingsIcon} from "../ui/icons/Icons.tsx";

import {Avatar} from "./Avatar.tsx";
import {PageHeader} from "./PageHeader.tsx";

const sidebarWidth = 280;

const Empty = ({children}: {children: string}) => (
    <Stack sx={{flexGrow: 1, alignItems: "center", justifyContent: "center", p: 3}}>
        <Typography color="text.secondary">{children}</Typography>
    </Stack>
);

const CharacterList = ({selectedId}: {selectedId: string | undefined}) => {
    const db = useDb("character", "image");
    const [, navigate] = useLocation();
    const [importing, setImporting] = useState(false);
    const [importError, setImportError] = useState<string | undefined>(undefined);

    const characters = db.findAll(db.query.selectFrom("character").selectAll().orderBy("name"));

    const importCard = async () => {
        setImporting(true);
        setImportError(undefined);
        try {
            const file = await window.files.openFile({
                title: "Import a character card",
                filters: [{name: "Character cards", extensions: ["png", "json"]}]
            });
            if (file) {
                navigate(`/characters/${importCharacterCard(db, file.data, file.name)}`);
            }
        } catch (error) {
            setImportError(error instanceof Error ? error.message : String(error));
        } finally {
            setImporting(false);
        }
    };

    return (
        <Stack sx={{width: sidebarWidth, flexShrink: 0, borderRight: 1, borderColor: "divider"}}>
            <PageHeader title="Characters" variant="h3">
                <Tooltip title="UI gallery">
                    <IconButton href="/gallery">
                        <PaletteIcon />
                    </IconButton>
                </Tooltip>
                <Tooltip title="Settings">
                    <IconButton href="/settings" data-testid="settings">
                        <SettingsIcon />
                    </IconButton>
                </Tooltip>
                <DropdownButton icon={<PlusIcon />} disabled={importing} align="end" data-testid="add-character">
                    <MenuItem href="/characters/new" data-testid="new-character">
                        New character
                    </MenuItem>
                    <MenuItem onClick={() => void importCard()} data-testid="import-character">
                        Import character card
                    </MenuItem>
                </DropdownButton>
            </PageHeader>
            {importing && (
                <Stack direction="row" spacing={1} sx={{alignItems: "center", px: 2, py: 1}} data-testid="importing">
                    <CircularProgress size={16} />
                    <Typography variant="caption" color="text.secondary">
                        Importing character card
                    </Typography>
                </Stack>
            )}
            {importError && (
                <Alert severity="error" onClose={() => setImportError(undefined)} data-testid="import-error">
                    {importError}
                </Alert>
            )}
            {characters.length === 0 && <Empty>No characters yet.</Empty>}
            {characters.length > 0 && (
                <ScrollArea padding={1} data-testid="character-list">
                    <List disablePadding>
                        {characters.map(character => (
                            <ListItemButton
                                key={character.id}
                                href={`/characters/${character.id}`}
                                selected={character.id === selectedId}
                                sx={{borderRadius: 1}}
                            >
                                <ListItemIcon>
                                    <Avatar imageId={character.avatarImageId} name={character.name} size={24} />
                                </ListItemIcon>
                                <ListItemText primary={character.name} slotProps={{primary: {noWrap: true}}} />
                            </ListItemButton>
                        ))}
                    </List>
                </ScrollArea>
            )}
        </Stack>
    );
};

const ConversationList = ({characterId}: {characterId: string}) => {
    const db = useDb("character", "conversation", "image", "message");
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState<string | undefined>(undefined);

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
            setExportError(error instanceof Error ? error.message : String(error));
        } finally {
            setExporting(false);
        }
    };

    return (
        <>
            <PageHeader
                title={character.name}
                avatar={<Avatar imageId={character.avatarImageId} name={character.name} testId="character-avatar" />}
            >
                <Tooltip title={canExport ? "Export character card" : "Exporting needs a PNG avatar image"}>
                    <span>
                        <IconButton
                            onClick={exportCard}
                            disabled={!canExport}
                            loading={exporting}
                            data-testid="export-character"
                        >
                            <DownloadIcon />
                        </IconButton>
                    </span>
                </Tooltip>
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
            {conversations.length === 0 && <Empty>No conversations yet.</Empty>}
            {conversations.length > 0 && (
                <ScrollArea padding={1} data-testid="conversation-list">
                    <List disablePadding>
                        {conversations.map(conversation => (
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
                                    secondary={formatDbTimestamp(conversation.createdAt)}
                                    slotProps={{primary: {noWrap: true}, secondary: {noWrap: true}}}
                                />
                            </ListItemButton>
                        ))}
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
                {!characterId && <Empty>Select a character to see its conversations.</Empty>}
                {characterId && <ConversationList characterId={characterId} />}
            </Box>
        </Stack>
    );
};
