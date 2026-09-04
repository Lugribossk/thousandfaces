import fs from "node:fs";

import {useState} from "react";
import {useLocation, useParams} from "wouter";

import {exportCharacterCard, importCharacterCard} from "../characters/characterCard.ts";
import {formatDbTimestamp} from "../data/timestamps.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import {openFileDialog, saveFileDialog} from "../files/fileDialogs.ts";
import {Alert} from "../ui/Alert.tsx";
import {Box} from "../ui/Box.tsx";
import {Divider} from "../ui/Divider.tsx";
import {ListItemButton} from "../ui/List.tsx";
import {LoadingIndicator} from "../ui/LoadingIndicator.tsx";
import {MenuItem} from "../ui/Menu.tsx";
import {Stack} from "../ui/Stack.tsx";
import {Tooltip} from "../ui/Tooltip.tsx";
import {Typography} from "../ui/Typography.tsx";
import {VirtualList} from "../ui/VirtualList.tsx";
import {Button} from "../ui/button/Button.tsx";
import {DropdownButton} from "../ui/button/DropdownButton.tsx";
import {IconButton} from "../ui/button/IconButton.tsx";
import {DownloadIcon, MessageSquareIcon, PaletteIcon, PencilIcon, PlusIcon, SettingsIcon} from "../ui/icons/Icons.tsx";

import {Avatar} from "./Avatar.tsx";

const sidebarWidth = 280;

const PageHeader = ({
    title,
    avatar,
    children
}: {
    title: string;
    avatar?: React.ReactNode;
    children?: React.ReactNode;
}) => (
    <Stack direction="row" spacing={1} style={{alignItems: "center", px: 2, py: 1.5}}>
        {avatar}
        <Typography variant="h2" style={{flexGrow: 1, whiteSpace: "nowrap", textOverflow: "ellipsis"}}>
            {title}
        </Typography>
        {children}
    </Stack>
);

const Empty = ({children}: {children: string}) => (
    <Box style={{flexGrow: 1, alignItems: "center", justifyContent: "center", p: 3}}>
        <Typography color="text.secondary">{children}</Typography>
    </Box>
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
            const path = await openFileDialog({
                title: "Import a character card",
                filter: "Character cards (*.png;*.json)|*.png;*.json"
            });
            if (path) {
                navigate(`/characters/${importCharacterCard(db, fs.readFileSync(path), path)}`);
            }
        } catch (error) {
            setImportError(error instanceof Error ? error.message : String(error));
        } finally {
            setImporting(false);
        }
    };

    return (
        <Box style={{width: sidebarWidth, flexShrink: 0, borderRightWidth: 1, borderColor: "divider"}}>
            <PageHeader title="Characters">
                <Tooltip title="UI gallery">
                    <IconButton onClick={() => navigate("/gallery")}>
                        <PaletteIcon />
                    </IconButton>
                </Tooltip>
                <Tooltip title="Settings">
                    <IconButton onClick={() => navigate("/settings")} testId="settings">
                        <SettingsIcon />
                    </IconButton>
                </Tooltip>
                <DropdownButton icon={<PlusIcon />} disabled={importing} align="end" testId="add-character">
                    <MenuItem onClick={() => navigate("/characters/new")} testId="new-character">
                        New character
                    </MenuItem>
                    <MenuItem onClick={() => void importCard()} testId="import-character">
                        Import character card
                    </MenuItem>
                </DropdownButton>
            </PageHeader>
            <Divider />
            {/* The file dialog's PowerShell process takes a moment to exit after the pick, so the wait needs a sign. */}
            {importing && (
                <Stack direction="row" spacing={1} style={{alignItems: "center", px: 2, py: 1}} testId="importing">
                    <LoadingIndicator size={6} style={{flexGrow: 0, gap: 0.5}} />
                    <Typography variant="caption" color="text.secondary">
                        Importing character card
                    </Typography>
                </Stack>
            )}
            {importError && (
                <Alert severity="error" onClose={() => setImportError(undefined)} testId="import-error">
                    {importError}
                </Alert>
            )}
            {characters.length === 0 && <Empty>No characters yet.</Empty>}
            {characters.length > 0 && (
                <VirtualList spacing={0.5} padding={1} testId="character-list">
                    {characters.map(character => (
                        <ListItemButton
                            key={character.id}
                            icon={<Avatar imageId={character.avatarImageId} name={character.name} size={24} />}
                            selected={character.id === selectedId}
                            href={`/characters/${character.id}`}
                        >
                            {character.name}
                        </ListItemButton>
                    ))}
                </VirtualList>
            )}
        </Box>
    );
};

const ConversationList = ({characterId}: {characterId: string}) => {
    const db = useDb("character", "conversation", "image", "message");
    const [, navigate] = useLocation();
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
            const path = await saveFileDialog({
                title: "Export character card",
                filter: "Character card (*.png)|*.png",
                fileName: `${character.name}.png`
            });
            if (path) {
                fs.writeFileSync(path, exportCharacterCard(db, characterId));
            }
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
                    <IconButton
                        onClick={exportCard}
                        disabled={!canExport}
                        loading={exporting}
                        testId="export-character"
                    >
                        <DownloadIcon />
                    </IconButton>
                </Tooltip>
                <Tooltip title="Edit character">
                    <IconButton onClick={() => navigate(`/characters/${characterId}/edit`)} testId="edit-character">
                        <PencilIcon />
                    </IconButton>
                </Tooltip>
                <Button
                    startIcon={<PlusIcon />}
                    onClick={() => navigate(`/characters/${characterId}/new`)}
                    testId="new-conversation"
                >
                    New conversation
                </Button>
            </PageHeader>
            <Divider />
            {exportError && (
                <Alert severity="error" onClose={() => setExportError(undefined)} testId="export-error">
                    {exportError}
                </Alert>
            )}
            {conversations.length === 0 && <Empty>No conversations yet.</Empty>}
            {conversations.length > 0 && (
                <VirtualList spacing={0.5} padding={1} testId="conversation-list">
                    {conversations.map(conversation => (
                        <ListItemButton
                            key={conversation.id}
                            icon={<MessageSquareIcon />}
                            secondary={formatDbTimestamp(conversation.createdAt)}
                            href={`/conversations/${conversation.id}`}
                        >
                            {conversation.name}
                        </ListItemButton>
                    ))}
                </VirtualList>
            )}
        </>
    );
};

export const CharactersPage = () => {
    const {characterId} = useParams<{characterId?: string}>();

    return (
        <Box style={{flexDirection: "row", flexGrow: 1, minHeight: 0}}>
            <CharacterList selectedId={characterId} />
            <Box style={{flexGrow: 1, minWidth: 0}}>
                {!characterId && <Empty>Select a character to see its conversations.</Empty>}
                {characterId && <ConversationList characterId={characterId} />}
            </Box>
        </Box>
    );
};
