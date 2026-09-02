import {sql} from "kysely";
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
import {MessageSquareIcon, PaletteIcon, PlusIcon, UserIcon} from "../ui/icons/Icons.tsx";

import {CharacterDialog} from "./CharacterDialog.tsx";

const sidebarWidth = 280;

const PageHeader = ({title, children}: {title: string; children?: React.ReactNode}) => (
    <Stack direction="row" spacing={1} style={{alignItems: "center", px: 2, py: 1.5}}>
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
                                icon={<UserIcon />}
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

    const character = db.findUnique(db.query.selectFrom("character").selectAll().where("id", "=", characterId));
    const conversations = db.findAll(
        db.query
            .selectFrom("conversation")
            .selectAll()
            .where("characterId", "=", characterId)
            .orderBy("createdAt", "desc")
    );

    const handleNewConversation = () => {
        const character = db.findUnique(db.query.selectFrom("character").selectAll().where("id", "=", characterId));

        using tx = db.transaction();
        const {count} = db.findUnique(
            db.query
                .selectFrom("conversation")
                .select(eb => eb.fn.countAll<number>().as("count"))
                .where("characterId", "=", characterId)
        );
        const {id} = db.run(
            db.query
                .insertInto("conversation")
                .values({characterId, name: `Conversation ${count + 1}`, prompt: character.prompt})
                .returning("id")
        );
        db.run(
            db.query.insertInto("message").values({
                conversationId: id,
                role: "assistant",
                content: character.firstMessage,
                completedAt: sql<string>`datetime('subsec')`
            })
        );
        tx.commit();

        navigate(`/conversations/${id}`);
    };

    return (
        <>
            <PageHeader title={character.name}>
                <Button startIcon={<PlusIcon />} onClick={handleNewConversation} testId="new-conversation">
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
