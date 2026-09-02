import type {Selectable} from "kysely";
import {useState} from "react";
import {useLocation, useParams} from "wouter";

import {sendMessage} from "../data/conversations.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import type {Conversation, Message} from "../db/schema.ts";
import {Box} from "../ui/Box.tsx";
import {Divider} from "../ui/Divider.tsx";
import {IconButton} from "../ui/IconButton.tsx";
import {LoadingIndicator} from "../ui/LoadingIndicator.tsx";
import {Paper} from "../ui/Paper.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {Stack} from "../ui/Stack.tsx";
import {TextField} from "../ui/TextField.tsx";
import {Tooltip} from "../ui/Tooltip.tsx";
import {Typography} from "../ui/Typography.tsx";
import {ArrowLeftIcon, SendIcon} from "../ui/icons/Icons.tsx";

const Bubble = ({role, children, testId}: {role: Message["role"]; children: React.ReactNode; testId?: string}) => {
    const fromUser = role === "user";

    return (
        <Paper
            testId={testId}
            style={{
                alignSelf: fromUser ? "flex-end" : "flex-start",
                maxWidth: "75%",
                py: 1,
                px: 1.5,
                ...(fromUser ? {bgcolor: "primary.main", borderColor: "primary.main"} : {})
            }}
        >
            {children}
        </Paper>
    );
};

const MessageBubble = ({message}: {message: Selectable<Message>}) => (
    <Bubble role={message.role} testId={`message-${message.role}`}>
        <Typography color={message.role === "user" ? "primary.contrastText" : undefined}>
            {message.content ?? ""}
        </Typography>
    </Bubble>
);

/** Shown in place of the reply that is being generated. */
const PendingBubble = () => (
    <Bubble role="assistant" testId="reply-pending">
        <LoadingIndicator size={6} style={{height: 20}} />
    </Bubble>
);

/** The conversation prompt, editable until the user has sent a message. */
const PromptEditor = ({conversation}: {conversation: Selectable<Conversation>}) => {
    const db = useDb("conversation");

    return (
        <>
            <TextField
                label="Prompt"
                helperText="Can be tweaked until you send the first message."
                value={conversation.prompt}
                onChange={prompt =>
                    db.run(db.query.updateTable("conversation").set({prompt}).where("id", "=", conversation.id))
                }
                multiline
                minRows={2}
                maxRows={8}
                fullWidth
                style={{px: 2, py: 1.5}}
                testId="conversation-prompt"
            />
            <Divider />
        </>
    );
};

const Composer = ({conversationId, disabled}: {conversationId: string; disabled: boolean}) => {
    const db = useDb("character", "conversation", "message");
    const [draft, setDraft] = useState("");

    const send = () => {
        const content = draft.trim();
        if (content === "" || disabled) {
            return;
        }
        sendMessage(db, conversationId, content);
        setDraft("");
    };

    return (
        <Stack direction="row" spacing={1} style={{alignItems: "flex-end", p: 2}}>
            <TextField
                placeholder="Write a message"
                value={draft}
                onChange={setDraft}
                onSubmit={send}
                multiline
                minRows={1}
                maxRows={6}
                autoFocus
                style={{flexGrow: 1}}
                testId="composer"
            />
            <Tooltip title="Enter to send, shift-enter to insert a new line">
                <IconButton onClick={send} disabled={draft.trim() === "" || disabled} testId="send">
                    <SendIcon />
                </IconButton>
            </Tooltip>
        </Stack>
    );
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
            .select("character.name as characterName")
            .where("conversation.id", "=", conversationId)
    );
    const messages = db.findAll(
        db.query.selectFrom("message").selectAll().where("conversationId", "=", conversationId).orderBy("createdAt")
    );
    // The reply to the user's last message is still on its way.
    const replyPending = messages.at(-1)?.role === "user";
    // The prompt is only editable before the user has written anything.
    const promptEditable = !messages.some(message => message.role === "user");

    return (
        <Box style={{flexGrow: 1, minHeight: 0}}>
            <Stack direction="row" spacing={1} style={{alignItems: "center", px: 2, py: 1.5}}>
                <IconButton onClick={() => navigate(`/characters/${conversation.characterId}`)} testId="back">
                    <ArrowLeftIcon />
                </IconButton>
                <Box style={{flexGrow: 1, minWidth: 0}}>
                    <Typography variant="h3" style={{whiteSpace: "nowrap", textOverflow: "ellipsis"}}>
                        {conversation.name}
                    </Typography>
                    <Typography variant="caption">{conversation.characterName}</Typography>
                </Box>
            </Stack>
            <Divider />
            {promptEditable && <PromptEditor conversation={conversation} />}
            <ScrollArea>
                <Stack spacing={1.5} style={{p: 2}}>
                    {messages.map(message => (
                        <MessageBubble key={message.id} message={message} />
                    ))}
                    {replyPending && <PendingBubble />}
                </Stack>
            </ScrollArea>
            <Divider />
            <Composer conversationId={conversationId} disabled={replyPending} />
        </Box>
    );
};
