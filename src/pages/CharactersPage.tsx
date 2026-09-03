import {useState} from "react";
import {useLocation, useParams} from "wouter";

import {formatDbTimestamp} from "../data/timestamps.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import {Box} from "../ui/Box.tsx";
import {Button} from "../ui/Button.tsx";
import {Divider} from "../ui/Divider.tsx";
import {IconButton} from "../ui/IconButton.tsx";
import {List, ListItemButton} from "../ui/List.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {Stack} from "../ui/Stack.tsx";
import {Tooltip} from "../ui/Tooltip.tsx";
import {Typography} from "../ui/Typography.tsx";
import {MessageSquareIcon, PaletteIcon, PencilIcon, PlusIcon, SettingsIcon} from "../ui/icons/Icons.tsx";

import {Avatar} from "./Avatar.tsx";
import {CharacterDialog} from "./CharacterDialog.tsx";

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
    const db = useDb("character");
    const [, navigate] = useLocation();
    const [creating, setCreating] = useState(false);

    const characters = db.findAll(db.query.selectFrom("character").selectAll().orderBy("name"));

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
                <Tooltip title="New character">
                    <IconButton onClick={() => setCreating(true)} testId="new-character">
                        <PlusIcon />
                    </IconButton>
                </Tooltip>
            </PageHeader>
            <Divider />
            {characters.length === 0 && <Empty>No characters yet.</Empty>}
            {characters.length > 0 && (
                <ScrollArea>
                    <List style={{p: 1}}>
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
                    </List>
                </ScrollArea>
            )}
            {creating && <CharacterDialog onClose={() => setCreating(false)} />}
        </Box>
    );
};

const ConversationList = ({characterId}: {characterId: string}) => {
    const db = useDb("character", "conversation", "message");
    const [, navigate] = useLocation();
    const [editing, setEditing] = useState(false);

    const character = db.findUnique(db.query.selectFrom("character").selectAll().where("id", "=", characterId));
    const conversations = db.findAll(
        db.query
            .selectFrom("conversation")
            .selectAll()
            .where("characterId", "=", characterId)
            .orderBy("createdAt", "desc")
    );

    return (
        <>
            <PageHeader
                title={character.name}
                avatar={<Avatar imageId={character.avatarImageId} name={character.name} testId="character-avatar" />}
            >
                <Tooltip title="Edit character">
                    <IconButton onClick={() => setEditing(true)} testId="edit-character">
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
            {conversations.length === 0 && <Empty>No conversations yet.</Empty>}
            {conversations.length > 0 && (
                <ScrollArea>
                    <List style={{p: 1}}>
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
                    </List>
                </ScrollArea>
            )}
            {editing && <CharacterDialog character={character} onClose={() => setEditing(false)} />}
        </>
    );
};

export const CharactersPage = () => {
    const {characterId} = useParams<{characterId?: string}>();

    return (
        <Box style={{flexDirection: "row", flexGrow: 1, minHeight: 0}}>
            <CharacterList selectedId={characterId} />
            <Box style={{flexGrow: 1, minWidth: 0}}>
                {characterId === undefined && <Empty>Select a character to see its conversations.</Empty>}
                {characterId !== undefined && <ConversationList characterId={characterId} />}
            </Box>
        </Box>
    );
};
