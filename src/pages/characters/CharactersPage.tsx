import {
    Alert,
    Box,
    Button,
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
import {useParams} from "wouter";

import {exportCharacterCard} from "../../characters/characterCard.ts";
import {errorMessage} from "../../data/errors.ts";
import {formatDbTimestamp} from "../../data/timestamps.ts";
import {useDb} from "../../db/DatabaseProvider.ts";
import {EmptyState} from "../../ui/EmptyState.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {EllipsisVerticalIcon, MessageSquareIcon, PencilIcon, PlusIcon} from "../../ui/icons/Icons.tsx";
import {MemoriesDialog} from "../MemoriesDialog.tsx";
import {PortraitAvatar} from "../PortraitAvatar.tsx";

import {CharacterList} from "./CharacterList.tsx";

/** The selected character with its conversations, and the menu for its memories, lore and card export. */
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
                            .unionAll(step =>
                                step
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
