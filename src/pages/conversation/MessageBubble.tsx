import {CircularProgress, Divider, IconButton, Paper, Stack, Tooltip, Typography, useTheme} from "@mui/material";
import type {Selectable} from "kysely";
import {memo, type MouseEvent, type RefObject, useState} from "react";
import {useTranslation} from "react-i18next";

import type {Message} from "../../db/schema.ts";
import {type MacroNames, resolveMacros} from "../../prompt/macros.ts";
import type {PathEntry} from "../../prompt/messageTree.ts";
import {Pager} from "../../ui/Pager.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {
    BookmarkIcon,
    CheckIcon,
    MessageCirclePlusIcon,
    PencilIcon,
    MessageSquareMoreIcon,
    RefreshCwIcon,
    Trash2Icon,
    Volume2Icon,
    VolumeXIcon,
    WandSparklesIcon,
    XIcon
} from "../../ui/icons/Icons.tsx";
import {MessageText} from "../../ui/message/MessageText.tsx";
import {ThinkingBlock} from "../../ui/message/ThinkingBlock.tsx";

import {MessageImage} from "./MessageImage.tsx";

/** What the page does when a message's controls are used. */
export type MessageActions = {
    swipe: (sibling: Selectable<Message>) => void;
    /** Generates another take. Without activating it, the branch on screen stays and the take is there to swipe to. */
    regenerate: (message: Selectable<Message>, activate: boolean) => void;
    delete: (message: Selectable<Message>) => void;
    edit: (message: Selectable<Message>, content: string) => void;
    /** Puts the composer into rewrite mode for the message, whose send becomes a model rewrite of it. */
    rewrite: (message: Selectable<Message>) => void;
    /** Has the model write on from where the reply stops, appending to it. */
    continue: (message: Selectable<Message>) => void;
    /** Reads the message aloud from the start. */
    speak: (message: Selectable<Message>) => void;
    stopSpeaking: () => void;
};

type MessageBubbleProps = {
    entry: PathEntry;
    /** Disables the controls that would start or change a generation, since only one reply is generated at a time. */
    busy: boolean;
    /** The last message always shows its controls, the others only while hovered. */
    latest: boolean;
    /** Whether there is a text-to-speech connection to read the message with, which is what shows the speaker button. */
    canSpeak: boolean;
    /** Whether this message is the one being read aloud. */
    speaking: boolean;
    /** Why reading this message stopped, until another starts. */
    speechError: string | undefined;
    /** For showing the name macros resolved. The stored text keeps them. */
    names: MacroNames;
    /** Behind a ref so the bubbles can be memoized while the handlers still see the current page state. */
    actions: RefObject<MessageActions>;
    /** The memories the model saved with this reply, so a save does not go unnoticed and can be checked in the dialog. */
    memories: {id: string; content: string}[];
};

/** Shared by every bubble without memories, so the memo comparison sees the same empty list each render. */
export const noMemories: MessageBubbleProps["memories"] = [];

/**
 * The rows come back from the database as new objects on every render, so memoizing on identity would never hit. This
 * compares what the bubble shows instead, so a streaming update only re-renders the bubble that changed.
 */
const sameBubble = (a: MessageBubbleProps, b: MessageBubbleProps): boolean =>
    a.busy === b.busy &&
    a.latest === b.latest &&
    a.canSpeak === b.canSpeak &&
    a.speaking === b.speaking &&
    a.speechError === b.speechError &&
    a.names.char === b.names.char &&
    a.names.user === b.names.user &&
    a.entry.index === b.entry.index &&
    a.entry.childCount === b.entry.childCount &&
    a.entry.siblings.length === b.entry.siblings.length &&
    a.memories.length === b.memories.length &&
    a.memories.every((memory, i) => memory.id === b.memories[i]!.id && memory.content === b.memories[i]!.content) &&
    (Object.keys(a.entry.message) as (keyof Selectable<Message>)[]).every(
        key => a.entry.message[key] === b.entry.message[key]
    );

export const MessageBubble = memo(
    ({
        entry: {message, siblings, index, childCount},
        busy,
        latest,
        canSpeak,
        speaking,
        speechError,
        names,
        actions,
        memories
    }: MessageBubbleProps) => {
        const theme = useTheme();
        const {t} = useTranslation();
        const onSwipe = (sibling: Selectable<Message>) => actions.current.swipe(sibling);
        // Holding any modifier key generates the take in the background, without switching to it.
        const onRegenerate = (event: MouseEvent<HTMLElement>) =>
            actions.current.regenerate(message, !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey));
        // Right-clicking does the same, as one hand is enough for that. Disabled buttons get no click events at all,
        // but the context menu event still fires, so it needs the check.
        const onRegenerateInBackground = (event: MouseEvent<HTMLElement>) => {
            event.preventDefault();
            if (!busy) {
                actions.current.regenerate(message, false);
            }
        };
        const onDelete = () => actions.current.delete(message);
        const onEdit = (content: string) => actions.current.edit(message, content);
        const [draft, setDraft] = useState<string | undefined>(undefined);
        const fromUser = message.role === "user";
        const pending = message.completedAt === null;
        // Nothing to show yet while the model is still thinking or connecting.
        const empty = message.content === null && message.thinking === null;
        // The greeting is the root of the conversation: nothing to regenerate it from, and deleting it would empty the tree.
        const isRoot = message.parentId === null;
        const editing = draft !== undefined;
        // Older messages keep their controls out of sight until the mouse is over the message or a control has focus.
        // The row keeps its height either way, so hovering does not shift the messages below.
        const hideControls = !latest && !editing;

        const saveEdit = () => {
            const content = draft?.trim() ?? "";
            if (content === "") {
                return;
            }
            setDraft(undefined);
            if (content !== message.content) {
                onEdit(content);
            }
        };

        return (
            <Stack
                spacing={0.25}
                sx={{
                    width: "100%",
                    "&:hover .message-controls, &:focus-within .message-controls": {opacity: 1}
                }}
            >
                <Typography variant="caption" sx={{fontWeight: "medium"}}>
                    {fromUser ? names.user : names.char}
                </Typography>
                {editing && (
                    <TextField
                        value={draft}
                        onChange={setDraft}
                        onSubmit={saveEdit}
                        multiline
                        minRows={1}
                        maxRows={12}
                        autoFocus
                        fullWidth
                        testId="message-editor"
                    />
                )}
                {!editing && (
                    <Paper
                        data-testid={`message-${message.role}`}
                        sx={{
                            py: 1,
                            px: 1.5,
                            display: "flex",
                            flexDirection: "column",
                            gap: 0.5,
                            ...(fromUser ? {bgcolor: "background.user"} : {})
                        }}
                    >
                        {message.thinking !== null && (
                            <ThinkingBlock
                                thinking={message.thinking}
                                streaming={pending && message.content === null}
                            />
                        )}
                        {message.attachmentImageId !== null && (
                            <MessageImage imageId={message.attachmentImageId} testId="message-attachment" />
                        )}
                        {message.shownImageId !== null && (
                            <MessageImage imageId={message.shownImageId} testId="message-shown-image" />
                        )}
                        {message.content !== null && <MessageText text={resolveMacros(message.content, names)} />}
                        {memories.length > 0 && (
                            <Tooltip
                                title={
                                    <Stack spacing={0.5}>
                                        {memories.map(memory => (
                                            <span key={memory.id}>{resolveMacros(memory.content, names)}</span>
                                        ))}
                                    </Stack>
                                }
                            >
                                <Stack
                                    direction="row"
                                    spacing={0.5}
                                    sx={{alignItems: "center", color: "text.secondary", alignSelf: "flex-start"}}
                                    data-testid="message-memories"
                                >
                                    <BookmarkIcon fontSize="inherit" />
                                    <Typography variant="caption">
                                        {t("message.remembered", {count: memories.length})}
                                    </Typography>
                                </Stack>
                            </Tooltip>
                        )}
                        {pending && empty && <CircularProgress size={16} data-testid="reply-pending" />}
                        {message.error !== null && (
                            <Typography
                                variant="caption"
                                color="error.main"
                                sx={{userSelect: "text"}}
                                data-testid="message-error"
                            >
                                {message.error}
                            </Typography>
                        )}
                    </Paper>
                )}
                <Stack
                    direction="row"
                    className="message-controls"
                    sx={{
                        alignItems: "center",
                        // Tighter buttons than the default small ones, so the row takes less of the space between messages.
                        "& .MuiIconButton-root": {p: 0.5},
                        opacity: hideControls ? 0 : 1,
                        transition: theme.transitions.create("opacity", {duration: theme.transitions.duration.shorter})
                    }}
                    data-testid="message-controls"
                >
                    {editing && (
                        <>
                            <Tooltip title={t("common.save")}>
                                <IconButton size="small" onClick={saveEdit} data-testid="save-edit">
                                    <CheckIcon fontSize="inherit" />
                                </IconButton>
                            </Tooltip>
                            <Tooltip title={t("common.cancel")}>
                                <IconButton size="small" onClick={() => setDraft(undefined)} data-testid="cancel-edit">
                                    <XIcon fontSize="inherit" />
                                </IconButton>
                            </Tooltip>
                        </>
                    )}
                    {/* Swipe controls are shown even without alternatives so the other buttons stay put when one appears.
                    Swiping works while a reply is generated: it only changes what is shown, the reply streams on. */}
                    {!editing && !isRoot && (
                        <Pager
                            index={index}
                            count={siblings.length}
                            onChange={target => onSwipe(siblings[target]!)}
                            testId="swipe"
                        />
                    )}
                    {!editing && (
                        <IconButton
                            title={t("common.edit")}
                            size="small"
                            onClick={() => setDraft(message.content ?? "")}
                            disabled={busy || pending}
                            data-testid="edit-message"
                        >
                            <PencilIcon fontSize="inherit" />
                        </IconButton>
                    )}
                    {/* A failed reply without text has no draft to rewrite. */}
                    {!editing && !fromUser && !isRoot && (
                        <IconButton
                            title={t("message.rewrite")}
                            size="small"
                            onClick={() => actions.current.rewrite(message)}
                            disabled={busy || pending || message.content === null}
                            data-testid="rewrite-message"
                        >
                            <WandSparklesIcon fontSize="inherit" />
                        </IconButton>
                    )}
                    {/* On an assistant message another take of the reply before it; on an orphaned user turn, one with no
                    reply below it, the reply to it - the way back after the last reply was deleted. */}
                    {!editing && (!fromUser ? !isRoot : childCount === 0) && (
                        <IconButton
                            title={t("message.regenerateHint", {
                                action: fromUser ? t("message.generateReply") : t("message.regenerate")
                            })}
                            size="small"
                            onClick={onRegenerate}
                            onContextMenu={onRegenerateInBackground}
                            disabled={busy}
                            data-testid="regenerate"
                        >
                            {fromUser ? (
                                <MessageCirclePlusIcon fontSize="inherit" />
                            ) : (
                                <RefreshCwIcon fontSize="inherit" />
                            )}
                        </IconButton>
                    )}
                    {/* Only the last reply, since extending an earlier one would change what the messages after it answered.
                    Last in the row so the buttons before it line up with the other messages'. The greeting counts too. */}
                    {!editing && !fromUser && latest && (
                        <IconButton
                            title={t("message.continue")}
                            size="small"
                            onClick={() => actions.current.continue(message)}
                            disabled={busy || pending || message.content === null}
                            data-testid="continue-message"
                        >
                            <MessageSquareMoreIcon fontSize="inherit" />
                        </IconButton>
                    )}
                    {/* Set apart from the generation buttons by the divider, and both of its states are speaker glyphs, so
                    it does not pair up with the continue button as playback controls. Reading works on a reply that is
                    still streaming in, which is then followed to its end. */}
                    {!editing && !fromUser && canSpeak && (
                        <>
                            <Divider orientation="vertical" flexItem sx={{mx: 0.5, my: 0.75}} />
                            <IconButton
                                title={speechError ?? (speaking ? t("message.stopSpeaking") : t("message.speak"))}
                                size="small"
                                color={speechError ? "error" : "default"}
                                onClick={() =>
                                    speaking ? actions.current.stopSpeaking() : actions.current.speak(message)
                                }
                                disabled={message.content === null}
                                data-testid="speak-message"
                            >
                                {speaking && <VolumeXIcon fontSize="inherit" />}
                                {!speaking && <Volume2Icon fontSize="inherit" />}
                            </IconButton>
                        </>
                    )}
                    {!editing && !isRoot && (
                        <IconButton
                            title={t("common.delete")}
                            size="small"
                            onClick={onDelete}
                            disabled={busy}
                            sx={{ml: "auto"}}
                            data-testid="delete-message"
                        >
                            <Trash2Icon fontSize="inherit" />
                        </IconButton>
                    )}
                </Stack>
            </Stack>
        );
    },
    sameBubble
);
