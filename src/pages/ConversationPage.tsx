import type {Selectable} from "kysely";
import {useLocation, useParams} from "wouter";

import {dbNow} from "../data/timestamps.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import type {Message} from "../db/schema.ts";
import {useLlm} from "../llm/LlmProvider.ts";
import {Box} from "../ui/Box.tsx";
import {Divider} from "../ui/Divider.tsx";
import {LoadingIndicator} from "../ui/LoadingIndicator.tsx";
import {Paper} from "../ui/Paper.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {Stack} from "../ui/Stack.tsx";
import {Typography} from "../ui/Typography.tsx";
import {IconButton} from "../ui/button/IconButton.tsx";
import {ArrowLeftIcon} from "../ui/icons/Icons.tsx";

import {Avatar} from "./Avatar.tsx";
import {Composer} from "./Composer.tsx";

const MessageBubble = ({message}: {message: Selectable<Message>}) => {
    const fromUser = message.role === "user";
    const pending = message.completedAt === null;
    // Nothing to show yet while the model is still thinking or connecting.
    const empty = message.content === null && message.thinking === null;

    return (
        <Paper
            testId={`message-${message.role}`}
            style={{
                alignSelf: fromUser ? "flex-end" : "flex-start",
                maxWidth: "75%",
                py: 1,
                px: 1.5,
                gap: 0.5,
                ...(fromUser ? {bgcolor: "primary.main", borderColor: "primary.main"} : {})
            }}
        >
            {message.thinking !== null && (
                <Typography variant="caption" color="text.secondary" testId="message-thinking">
                    {message.thinking}
                </Typography>
            )}
            {message.content !== null && (
                <Typography color={fromUser ? "primary.contrastText" : undefined}>{message.content}</Typography>
            )}
            {pending && empty && <LoadingIndicator size={6} style={{height: 20}} testId="reply-pending" />}
            {message.error !== null && (
                <Typography variant="caption" color="error.main" testId="message-error">
                    {message.error}
                </Typography>
            )}
        </Paper>
    );
};

const ConversationComposer = ({conversationId, parentId}: {conversationId: string; parentId: string | null}) => {
    const db = useDb("message");
    const llm = useLlm();

    // Only one reply is generated at a time, also across conversations.
    const busy = llm.generation !== undefined;
    const generatingHere = llm.generation?.conversationId === conversationId;

    /** Adds the message as a reply to the end of the chain and starts generating the answer. */
    const send = (content: string) => {
        const {id} = db.run(
            db.query
                .insertInto("message")
                .values({conversationId, role: "user", parentId, content, completedAt: dbNow})
                .returning("id")
        );
        void llm.reply(id);
    };

    return (
        <Composer
            onSend={send}
            disabled={busy}
            placeholder={busy && !generatingHere ? "A reply is being generated elsewhere" : undefined}
            onStop={generatingHere ? () => llm.stop() : undefined}
        />
    );
};

/**
 * Orders messages by following the parent chain from the root, since several are inserted within the same millisecond
 * when a conversation starts and timestamps alone cannot tell them apart. Where a message has several children, the
 * newest branch is followed.
 */
const chainOrder = (messages: Selectable<Message>[]): Selectable<Message>[] => {
    const childrenOf = new Map<string | null, Selectable<Message>[]>();
    for (const message of messages) {
        childrenOf.set(message.parentId, [...(childrenOf.get(message.parentId) ?? []), message]);
    }

    const ordered: Selectable<Message>[] = [];
    let parentId: string | null = null;
    for (let children = childrenOf.get(parentId); children; children = childrenOf.get(parentId)) {
        const next = children.at(-1)!;
        ordered.push(next);
        parentId = next.id;
    }
    return ordered;
};

export const ConversationPage = () => {
    const {conversationId} = useParams<{conversationId: string}>();
    const db = useDb("character", "conversation", "message");
    const [, navigate] = useLocation();

    const conversation = db.findUnique(
        db.query
            .selectFrom("conversation")
            .innerJoin("character", "character.id", "conversation.characterId")
            .selectAll("conversation")
            .select(["character.name as characterName", "character.avatarImageId as characterAvatarImageId"])
            .where("conversation.id", "=", conversationId)
    );
    const messages = chainOrder(
        db.findAll(
            db.query.selectFrom("message").selectAll().where("conversationId", "=", conversationId).orderBy("createdAt")
        )
    );
    return (
        <Box style={{flexGrow: 1, minHeight: 0}}>
            <Stack direction="row" spacing={1} style={{alignItems: "center", px: 2, py: 1.5}}>
                <IconButton onClick={() => navigate(`/characters/${conversation.characterId}`)} testId="back">
                    <ArrowLeftIcon />
                </IconButton>
                <Avatar imageId={conversation.characterAvatarImageId} name={conversation.characterName} />
                <Box style={{flexGrow: 1, minWidth: 0}}>
                    <Typography variant="h3" style={{whiteSpace: "nowrap", textOverflow: "ellipsis"}}>
                        {conversation.name}
                    </Typography>
                    <Typography variant="caption">{conversation.characterName}</Typography>
                </Box>
            </Stack>
            <Divider />
            <ScrollArea>
                <Stack spacing={1.5} style={{p: 2}}>
                    {messages.map(message => (
                        <MessageBubble key={message.id} message={message} />
                    ))}
                </Stack>
            </ScrollArea>
            <Divider />
            <ConversationComposer conversationId={conversationId} parentId={messages.at(-1)?.id ?? null} />
        </Box>
    );
};
