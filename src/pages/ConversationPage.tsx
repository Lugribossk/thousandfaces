import {
    Alert,
    Box,
    Button,
    CardContent,
    CircularProgress,
    DialogActions,
    DialogContent,
    Divider,
    IconButton,
    MenuItem,
    Paper,
    Popover,
    Stack,
    Tooltip,
    Typography,
    useTheme
} from "@mui/material";
import type {Selectable} from "kysely";
import {memo, type MouseEvent, type RefObject, Suspense, useEffect, useRef, useState} from "react";
import {useLocation, useParams} from "wouter";

import {errorMessage} from "../data/errors.ts";
import {type MacroNames, resolveMacros} from "../data/macros.ts";
import {MessageTree, type PathEntry} from "../data/messageTree.ts";
import {dbNow} from "../data/timestamps.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import type {Message} from "../db/schema.ts";
import {storeImageFile} from "../images/storeImageFile.ts";
import {useActiveModel, useActiveModelStore} from "../llm/ActiveModelProvider.ts";
import {useLlm} from "../llm/LlmProvider.ts";
import {estimateImageTokens} from "../llm/imageTokens.ts";
import {formatTokens} from "../llm/textTokens.ts";
import {sentAttachmentImageIds} from "../prompt/assembleContext.ts";
import {personaName} from "../prompt/personas.ts";
import {suggestConversationName} from "../prompt/suggestions.ts";
import {CardHeader} from "../ui/CardHeader.tsx";
import {DialogWithClose} from "../ui/DialogWithClose.tsx";
import {PageHeader} from "../ui/PageHeader.tsx";
import {Pager} from "../ui/Pager.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {DropdownButton} from "../ui/button/DropdownButton.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {useForm} from "../ui/form/useForm.ts";
import {
    BookmarkIcon,
    CheckIcon,
    EllipsisVerticalIcon,
    MessageCirclePlusIcon,
    PencilIcon,
    RefreshCwIcon,
    SparklesIcon,
    StepForwardIcon,
    Trash2Icon,
    WandSparklesIcon,
    XIcon
} from "../ui/icons/Icons.tsx";
import {MessageText} from "../ui/message/MessageText.tsx";
import {ThinkingBlock} from "../ui/message/ThinkingBlock.tsx";

import {type Attachment, Composer} from "./Composer.tsx";
import {MemoriesDialog} from "./MemoriesDialog.tsx";
import {MessageImage} from "./MessageImage.tsx";
import {PortraitAvatar} from "./PortraitAvatar.tsx";
import {PromptInspectorDialog} from "./PromptInspectorDialog.tsx";

/** What the page does when a message's controls are used. */
type MessageActions = {
    swipe: (sibling: Selectable<Message>) => void;
    /** Generates another take. Without activating it, the branch on screen stays and the take is there to swipe to. */
    regenerate: (message: Selectable<Message>, activate: boolean) => void;
    delete: (message: Selectable<Message>) => void;
    edit: (message: Selectable<Message>, content: string) => void;
    /** Puts the composer into rewrite mode for the message, whose send becomes a model rewrite of it. */
    rewrite: (message: Selectable<Message>) => void;
    /** Has the model write on from where the reply stops, appending to it. */
    continue: (message: Selectable<Message>) => void;
};

type MessageBubbleProps = {
    entry: PathEntry;
    /** Disables the controls that would start or change a generation, since only one reply is generated at a time. */
    busy: boolean;
    /** The last message shows its controls in full, the others dim them until hovered. */
    latest: boolean;
    /** For showing the name macros resolved. The stored text keeps them. */
    names: MacroNames;
    /** Behind a ref so the bubbles can be memoized while the handlers still see the current page state. */
    actions: RefObject<MessageActions>;
    /** The memories the model saved with this reply, so a save does not go unnoticed and can be checked in the dialog. */
    memories: {id: string; content: string}[];
};

/**
 * The rows come back from the database as new objects on every render, so memoizing on identity would never hit. This
 * compares what the bubble shows instead, so a streaming update only re-renders the bubble that changed.
 */
const sameBubble = (a: MessageBubbleProps, b: MessageBubbleProps): boolean =>
    a.busy === b.busy &&
    a.latest === b.latest &&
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

const MessageBubble = memo(function MessageBubble({
    entry: {message, siblings, index, childCount},
    busy,
    latest,
    names,
    actions,
    memories
}: MessageBubbleProps) {
    const theme = useTheme();
    const onSwipe = (sibling: Selectable<Message>) => actions.current.swipe(sibling);
    // Holding any modifier key generates the take in the background, without switching to it.
    const onRegenerate = (event: MouseEvent<HTMLElement>) =>
        actions.current.regenerate(message, !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey));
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
    // Controls on older messages are kept quiet at the disabled opacity, lighting up on hover. Disabled ones already
    // have that opacity, so putting it on the enabled ones keeps the row even instead of compounding on a dimmed row.
    const dim = !latest && !editing;
    const quiet = (disabled: boolean) =>
        dim && !disabled ? {opacity: theme.palette.action.disabledOpacity, "&:hover": {opacity: 1}} : {};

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
        <Stack spacing={0.25} sx={{width: "100%"}}>
            <Typography variant="caption" color="text.secondary" sx={{fontWeight: theme.typography.fontWeightMedium}}>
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
                        // The user's messages sit flat on the page, the character's are raised.
                        ...(fromUser ? {bgcolor: "background.default"} : {})
                    }}
                >
                    {message.thinking !== null && (
                        <ThinkingBlock thinking={message.thinking} streaming={pending && message.content === null} />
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
                                    {memories.length === 1
                                        ? "Remembered something"
                                        : `Remembered ${memories.length} things`}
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
            <Stack direction="row" sx={{alignItems: "center"}} data-testid="message-controls">
                {editing && (
                    <>
                        <Tooltip title="Save">
                            <IconButton size="small" onClick={saveEdit} data-testid="save-edit">
                                <CheckIcon fontSize="inherit" />
                            </IconButton>
                        </Tooltip>
                        <Tooltip title="Cancel">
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
                        dim={dim}
                        testId="swipe"
                    />
                )}
                {!editing && (
                    <IconButton
                        title="Edit"
                        size="small"
                        onClick={() => setDraft(message.content ?? "")}
                        disabled={busy || pending}
                        sx={quiet(busy || pending)}
                        data-testid="edit-message"
                    >
                        <PencilIcon fontSize="inherit" />
                    </IconButton>
                )}
                {/* A failed reply without text has no draft to rewrite. */}
                {!editing && !fromUser && !isRoot && (
                    <IconButton
                        title="Rewrite with direction"
                        size="small"
                        onClick={() => actions.current.rewrite(message)}
                        disabled={busy || pending || message.content === null}
                        sx={quiet(busy || pending || message.content === null)}
                        data-testid="rewrite-message"
                    >
                        <WandSparklesIcon fontSize="inherit" />
                    </IconButton>
                )}
                {/* On an assistant message another take of the reply before it; on an orphaned user turn, one with no
                    reply below it, the reply to it - the way back after the last reply was deleted. */}
                {!editing && (!fromUser ? !isRoot : childCount === 0) && (
                    <IconButton
                        title={`${fromUser ? "Generate a reply" : "Regenerate"} (hold a modifier key to stay on this one)`}
                        size="small"
                        onClick={onRegenerate}
                        disabled={busy}
                        sx={quiet(busy)}
                        data-testid="regenerate"
                    >
                        {fromUser ? <MessageCirclePlusIcon fontSize="inherit" /> : <RefreshCwIcon fontSize="inherit" />}
                    </IconButton>
                )}
                {/* Only the last reply, since extending an earlier one would change what the messages after it answered.
                    Last in the row so the buttons before it line up with the other messages'. The greeting counts too. */}
                {!editing && !fromUser && latest && (
                    <IconButton
                        title="Continue"
                        size="small"
                        onClick={() => actions.current.continue(message)}
                        disabled={busy || pending || message.content === null}
                        data-testid="continue-message"
                    >
                        <StepForwardIcon fontSize="inherit" />
                    </IconButton>
                )}
                {!editing && !isRoot && (
                    <IconButton
                        size="small"
                        onClick={onDelete}
                        disabled={busy}
                        sx={{ml: "auto", ...quiet(busy)}}
                        data-testid="delete-message"
                    >
                        <Trash2Icon fontSize="inherit" />
                    </IconButton>
                )}
            </Stack>
        </Stack>
    );
}, sameBubble);

/**
 * How full the model's context is, as a ring that opens a breakdown. Taken from the last reply on the visible branch that
 * reported its token usage: the prompt for the next reply will be roughly that reply's prompt plus the reply itself.
 */
const ContextUsage = ({path, prompt}: {path: PathEntry[]; prompt: string}) => {
    const theme = useTheme();
    const db = useDb("image");
    const active = useActiveModel();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const measuredIndex = path.findLastIndex(entry => entry.message.promptTokens !== null);
    if (active.contextWindow === undefined || measuredIndex === -1) {
        return null;
    }
    const measured = path[measuredIndex]!.message;
    const promptTokens = measured.promptTokens!;
    const used = promptTokens + (measured.completionTokens ?? 0);
    const fraction = Math.min(1, used / active.contextWindow);
    const nearlyFull = fraction > 0.9;

    // Providers only report the prompt as a whole. The images that went along are estimated per model family, and the
    // rest is split between the system prompt and the messages by their share of the text.
    const before = path.slice(0, measuredIndex).map(entry => entry.message);
    const sentImageIds = active.acceptsImages ? sentAttachmentImageIds(before) : [];
    const imageTokens =
        sentImageIds.length === 0
            ? 0
            : db
                  .findAll(db.query.selectFrom("image").select(["width", "height"]).where("id", "in", sentImageIds))
                  .reduce((sum, image) => sum + estimateImageTokens(active.modelId, image.width, image.height), 0);
    const textTokens = Math.max(0, promptTokens - imageTokens);
    const messageChars = before.reduce((sum, message) => sum + (message.content?.length ?? 0), 0);
    const systemTokens = Math.round((textTokens * prompt.length) / Math.max(1, prompt.length + messageChars));
    const conversationTokens = used - systemTokens - imageTokens;

    const segments: {label: string; tokens: number; color: string; estimate: boolean}[] = [
        {label: "System prompt", tokens: systemTokens, color: theme.palette.primary.dark, estimate: true},
        {label: "Conversation", tokens: conversationTokens, color: theme.palette.primary.light, estimate: true}
    ];
    if (sentImageIds.length > 0) {
        segments.push({
            label: sentImageIds.length === 1 ? "Image" : `Images (${sentImageIds.length})`,
            tokens: imageTokens,
            color: theme.palette.text.action,
            estimate: true
        });
    }
    segments.push({
        label: "Free",
        tokens: Math.max(0, active.contextWindow - used),
        color: theme.palette.divider,
        estimate: false
    });

    return (
        <>
            <IconButton onClick={event => setAnchor(event.currentTarget)} data-testid="context-usage">
                <CircularProgress
                    variant="determinate"
                    value={fraction * 100}
                    size={24}
                    color={nearlyFull ? "error" : "primary"}
                    // A faint full circle behind the arc, so the free part reads as the rest of the ring.
                    enableTrackSlot
                    sx={{"& .MuiCircularProgress-track": {color: "text.disabled"}}}
                />
            </IconButton>
            <Popover
                open={anchor !== null}
                anchorEl={anchor}
                onClose={() => setAnchor(null)}
                anchorOrigin={{vertical: "bottom", horizontal: "right"}}
                transformOrigin={{vertical: "top", horizontal: "right"}}
                slotProps={{paper: {"data-testid": "context-usage-panel", sx: {width: 280}} as object}}
            >
                {/* The popover's paper is the card itself. */}
                <CardHeader
                    title="Context usage"
                    subheader={`${formatTokens(used)} of ${formatTokens(active.contextWindow)} tokens · ${Math.round(fraction * 100)}%`}
                />
                <CardContent component={Stack} spacing={1.5}>
                    <Stack direction="row" sx={{height: 8, borderRadius: 1, overflow: "hidden"}}>
                        {segments.map(segment => (
                            <Box
                                key={segment.label}
                                sx={{flexGrow: segment.tokens, flexBasis: 0, height: "100%", bgcolor: segment.color}}
                            />
                        ))}
                    </Stack>
                    <Stack spacing={0.5}>
                        {segments.map(segment => (
                            <Stack key={segment.label} direction="row" spacing={1} sx={{alignItems: "center"}}>
                                <Box sx={{width: 8, height: 8, borderRadius: "50%", bgcolor: segment.color}} />
                                <Typography variant="caption" color="text.secondary" sx={{flexGrow: 1}}>
                                    {segment.label}
                                </Typography>
                                <Typography variant="caption">
                                    {`${segment.estimate ? "~" : ""}${formatTokens(segment.tokens)}`}
                                </Typography>
                            </Stack>
                        ))}
                    </Stack>
                </CardContent>
            </Popover>
        </>
    );
};

/** Says so above the composer when the active connection cannot be used, e.g. llama.cpp is not running, before sending fails. */
const ActiveModelBanner = () => {
    const activeModel = useActiveModelStore();
    const active = useActiveModel();
    if (!active.error) {
        return null;
    }
    return (
        <Alert
            severity="warning"
            square
            action={
                <Stack direction="row" spacing={1}>
                    <Button color="inherit" size="small" onClick={() => activeModel.forget()}>
                        Retry
                    </Button>
                    <Button color="inherit" size="small" href="/settings">
                        Settings
                    </Button>
                </Stack>
            }
            data-testid="active-model-error"
        >
            {active.error}
        </Alert>
    );
};

const ConversationComposer = ({
    conversationId,
    parentId,
    characterName,
    rewrite,
    onCancelRewrite
}: {
    conversationId: string;
    parentId: string | null;
    /** Who the rewrite direction is about, for the banner and placeholder. */
    characterName: string;
    /** The message the next send rewrites, or null for normal chatting. */
    rewrite: Selectable<Message> | null;
    onCancelRewrite: () => void;
}) => {
    const db = useDb("conversation", "image", "message");
    const llm = useLlm();

    // Only one reply is generated at a time, also across conversations.
    const busy = llm.generation !== undefined;
    const generatingHere = llm.generation?.conversationId === conversationId;

    /** Adds the message as a reply to the end of the active branch and starts generating the answer. */
    const send = (content: string, attachment: Attachment | undefined) => {
        using tx = db.transaction();
        const attachmentImageId = attachment ? storeImageFile(db, attachment.name, attachment.data) : null;
        const {id} = db.run(
            db.query
                .insertInto("message")
                .values({conversationId, role: "user", parentId, content, attachmentImageId, completedAt: dbNow})
                .returning("id")
        );
        db.run(db.query.updateTable("conversation").set({activeLeafId: id}).where("id", "=", conversationId));
        tx.commit();
        void llm.reply(id);
    };

    /** An empty direction is the super-regenerate: another take, deliberately unlike the draft. */
    const sendRewrite = (content: string) => {
        onCancelRewrite();
        void llm.rewrite(rewrite!.id, content);
    };

    return (
        <>
            {rewrite && (
                <Alert
                    severity="info"
                    square
                    action={
                        <Button color="inherit" size="small" onClick={onCancelRewrite} data-testid="cancel-rewrite">
                            Cancel
                        </Button>
                    }
                    data-testid="rewrite-banner"
                >
                    {`Rewriting ${characterName}'s reply. Describe the change and send, or send empty for a different approach. Esc cancels.`}
                </Alert>
            )}
            <Composer
                onSend={rewrite ? sendRewrite : send}
                disabled={busy}
                allowEmpty={!!rewrite}
                sendIcon={rewrite ? <WandSparklesIcon /> : undefined}
                placeholder={
                    rewrite
                        ? `e.g. "more terse", "he refuses first" - empty for a different approach`
                        : busy && !generatingHere
                          ? "A reply is being generated elsewhere"
                          : undefined
                }
                onStop={generatingHere ? () => llm.stop() : undefined}
            />
        </>
    );
};

/** How close to the end the list must be, in pixels, to keep following new content. */
const followTailThreshold = 40;

/** Scrolls the list to its end as the content grows, until the user scrolls up to read something. */
const useFollowTail = (content: unknown) => {
    const ref = useRef<HTMLDivElement>(null);
    const following = useRef(true);

    const onScroll = () => {
        const list = ref.current;
        if (list) {
            following.current = list.scrollHeight - list.scrollTop - list.clientHeight < followTailThreshold;
        }
    };

    useEffect(() => {
        const list = ref.current;
        if (list && following.current) {
            list.scrollTop = list.scrollHeight;
        }
    }, [content]);

    return {ref, onScroll};
};

const RenameConversationDialog = ({
    conversationId,
    name,
    names,
    messages,
    onClose
}: {
    conversationId: string;
    name: string;
    /** Who speaks in the transcript the suggested name is based on. */
    names: MacroNames;
    /** The active branch, which the suggested name is based on. */
    messages: Selectable<Message>[];
    onClose: () => void;
}) => {
    const db = useDb();
    const llm = useLlm();
    const [suggesting, setSuggesting] = useState(false);
    const [suggestError, setSuggestError] = useState<string | undefined>(undefined);
    const form = useForm({
        initialValues: {name},
        validate: {name: value => value.trim() === "" && "The name cannot be empty."},
        onSubmit: values => {
            db.run(
                db.query.updateTable("conversation").set({name: values.name.trim()}).where("id", "=", conversationId)
            );
            onClose();
        }
    });

    const suggest = async () => {
        setSuggesting(true);
        setSuggestError(undefined);
        try {
            form.setValues({name: await suggestConversationName(llm, messages, names)});
        } catch (error) {
            setSuggestError(errorMessage(error));
        } finally {
            setSuggesting(false);
        }
    };

    return (
        <DialogWithClose title="Rename conversation" onClose={onClose} testId="rename-conversation-dialog">
            <DialogContent>
                <Stack spacing={1}>
                    <TextField {...form.field("name")} label="Name" autoFocus fullWidth testId="conversation-name" />
                    {suggestError && (
                        <Alert severity="error" onClose={() => setSuggestError(undefined)} data-testid="suggest-error">
                            {suggestError}
                        </Alert>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button
                    variant="text"
                    startIcon={<SparklesIcon />}
                    onClick={() => void suggest()}
                    loading={suggesting}
                    disabled={form.submitting}
                    sx={{mr: "auto"}}
                    data-testid="suggest-conversation-name"
                >
                    Suggest
                </Button>
                <Button onClick={onClose}>Cancel</Button>
                <Button variant="contained" {...form.submitButton} data-testid="save-conversation-name">
                    Save
                </Button>
            </DialogActions>
        </DialogWithClose>
    );
};

/** Shared by every bubble without memories, so the memo comparison sees the same empty list each render. */
const noMemories: MessageBubbleProps["memories"] = [];

export const ConversationPage = () => {
    const {conversationId} = useParams<{conversationId: string}>();
    const [, navigate] = useLocation();
    const db = useDb("character", "conversation", "memory", "message", "persona");
    const llm = useLlm();

    const conversation = db.findUnique(
        db.query
            .selectFrom("conversation")
            .innerJoin("character", "character.id", "conversation.characterId")
            .selectAll("conversation")
            .select(["character.name as characterName", "character.avatarImageId as characterAvatarImageId"])
            .where("conversation.id", "=", conversationId)
    );
    const names: MacroNames = {char: conversation.characterName, user: personaName(db, conversation.personaId)};
    const tree = new MessageTree(
        db.findAll(db.query.selectFrom("message").selectAll().where("conversationId", "=", conversationId))
    );
    const path = tree.activePath(conversation.activeLeafId);
    // One query for the whole conversation rather than one per bubble on every streamed update. Bubbles only look up
    // their own message, so memories on swiped-away branches are simply never read. Filtering by conversation keeps the
    // SQL the same on every render, where a list of path ids would prepare a new statement per branch length.
    const memoriesByMessage = Map.groupBy(
        db.findAll(
            db.query
                .selectFrom("memory")
                .select(["id", "content", "sourceMessageId"])
                .where("sourceMessageId", "in", eb =>
                    eb.selectFrom("message").select("message.id").where("message.conversationId", "=", conversationId)
                )
                .orderBy("createdAt")
        ),
        memory => memory.sourceMessageId
    );
    const busy = llm.generation !== undefined;
    const last = path.at(-1)?.message;
    // The tail moves when a message is added or the last one streams in more text.
    const tail = useFollowTail(`${path.length} ${last?.id} ${last?.content?.length} ${last?.thinking?.length}`);

    /** Shows the branch under the sibling, continuing down the newest replies where it forks. */
    const swipeTo = (sibling: Selectable<Message>) => {
        const leaf = tree.newestLeaf(sibling.id) ?? sibling;
        db.run(db.query.updateTable("conversation").set({activeLeafId: leaf.id}).where("id", "=", conversationId));
    };

    /**
     * An edited user message becomes a sibling of the original with a fresh reply, so the old branch stays available. An
     * edited reply is just corrected in place.
     */
    const editMessage = (message: Selectable<Message>, content: string) => {
        if (message.role === "assistant") {
            db.run(db.query.updateTable("message").set({content}).where("id", "=", message.id));
            return;
        }
        using tx = db.transaction();
        const {id} = db.run(
            db.query
                .insertInto("message")
                .values({conversationId, role: "user", parentId: message.parentId, content, completedAt: dbNow})
                .returning("id")
        );
        db.run(db.query.updateTable("conversation").set({activeLeafId: id}).where("id", "=", conversationId));
        tx.commit();
        void llm.reply(id);
    };

    /** Removes the message and its descendants through the cascading foreign key, moving the leaf to what is left. */
    const deleteMessage = (message: Selectable<Message>) => {
        const leaf = tree.leafAfterDeleting(message.id);
        using tx = db.transaction();
        db.run(db.query.deleteFrom("message").where("id", "=", message.id));
        db.run(
            db.query
                .updateTable("conversation")
                .set({activeLeafId: leaf?.id ?? null})
                .where("id", "=", conversationId)
        );
        tx.commit();
    };

    const [renaming, setRenaming] = useState(false);
    const [showingMemories, setShowingMemories] = useState(false);
    const [inspectingPrompt, setInspectingPrompt] = useState(false);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    /** The message the composer's next send will rewrite, or null for normal chatting. */
    const [rewriteTarget, setRewriteTarget] = useState<Selectable<Message> | null>(null);

    // Escape leaves rewrite mode, like the banner's cancel button, unless it is closing a dialog.
    useEffect(() => {
        if (!rewriteTarget) {
            return;
        }
        const onKey = (event: KeyboardEvent) => {
            const inDialog = event.target instanceof Element && event.target.closest("[role=dialog]");
            if (event.key === "Escape" && !inDialog) {
                setRewriteTarget(null);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [rewriteTarget]);
    /** The messages and their memories go with it through the cascading foreign keys. */
    const deleteConversation = () => {
        if (llm.generation?.conversationId === conversationId) {
            llm.stop();
        }
        // Leave first, so the page is not rendered against a row that is gone.
        navigate(`/characters/${conversation.characterId}`);
        db.run(db.query.deleteFrom("conversation").where("id", "=", conversationId));
    };

    // Refreshed every render so the memoized bubbles always reach the handlers closing over the current tree.
    const actions = useRef<MessageActions>({
        swipe: swipeTo,
        regenerate: () => {},
        delete: deleteMessage,
        edit: editMessage,
        rewrite: () => {},
        continue: () => {}
    });
    actions.current = {
        swipe: swipeTo,
        // A user turn is answered directly; an assistant turn's alternative hangs off the user turn before it.
        regenerate: (message, activate) =>
            void llm.reply(message.role === "user" ? message.id : message.parentId!, {activate}),
        delete: deleteMessage,
        edit: editMessage,
        rewrite: setRewriteTarget,
        continue: message => void llm.continue(message.id)
    };

    return (
        <Stack sx={{flexGrow: 1, minHeight: 0}}>
            <PageHeader
                backTo={`/characters/${conversation.characterId}`}
                avatar={
                    <PortraitAvatar imageId={conversation.characterAvatarImageId} name={conversation.characterName} />
                }
                title={
                    <Box sx={{flexGrow: 1, minWidth: 0}}>
                        <Typography variant="h3" noWrap>
                            {conversation.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                            {conversation.characterName}
                        </Typography>
                    </Box>
                }
            >
                {/* Nothing is shown until the model is known, or if the connection fails, since the composer reports that. */}
                <Suspense>
                    <ContextUsage path={path} prompt={conversation.prompt} />
                </Suspense>
                <DropdownButton icon={<EllipsisVerticalIcon />} align="end" data-testid="conversation-menu">
                    <MenuItem onClick={() => setShowingMemories(true)} data-testid="show-memories">
                        Memories
                    </MenuItem>
                    <MenuItem onClick={() => setInspectingPrompt(true)} data-testid="inspect-prompt">
                        Inspect prompt
                    </MenuItem>
                    <MenuItem onClick={() => setRenaming(true)} data-testid="rename-conversation">
                        Rename conversation
                    </MenuItem>
                    <MenuItem onClick={() => setConfirmingDelete(true)} data-testid="delete-conversation">
                        Delete conversation
                    </MenuItem>
                </DropdownButton>
            </PageHeader>
            {showingMemories && (
                <MemoriesDialog
                    characterId={conversation.characterId}
                    characterName={conversation.characterName}
                    conversationId={conversationId}
                    onClose={() => setShowingMemories(false)}
                />
            )}
            {inspectingPrompt && (
                <PromptInspectorDialog
                    conversation={conversation}
                    names={names}
                    path={path.map(entry => entry.message)}
                    onClose={() => setInspectingPrompt(false)}
                />
            )}
            {renaming && (
                <RenameConversationDialog
                    conversationId={conversationId}
                    name={conversation.name}
                    names={names}
                    messages={path.map(entry => entry.message)}
                    onClose={() => setRenaming(false)}
                />
            )}
            {confirmingDelete && (
                <DialogWithClose
                    title="Delete conversation"
                    onClose={() => setConfirmingDelete(false)}
                    testId="delete-conversation-dialog"
                >
                    <DialogContent>
                        <Typography>
                            {`Delete "${conversation.name}" with all of its messages? Memories the character saved during it are removed too.`}
                        </Typography>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setConfirmingDelete(false)}>Cancel</Button>
                        <Button
                            variant="contained"
                            color="error"
                            onClick={deleteConversation}
                            data-testid="confirm-delete-conversation"
                        >
                            Delete
                        </Button>
                    </DialogActions>
                </DialogWithClose>
            )}
            <ScrollArea ref={tail.ref} onScroll={tail.onScroll} spacing={1.5} padding={2} data-testid="messages">
                {path.map(entry => (
                    <MessageBubble
                        key={entry.message.id}
                        entry={entry}
                        busy={busy}
                        latest={entry === path.at(-1)}
                        names={names}
                        actions={actions}
                        memories={memoriesByMessage.get(entry.message.id) ?? noMemories}
                    />
                ))}
            </ScrollArea>
            <Divider />
            {/* Shows nothing until the model is known, and stays out of the way when it is fine. */}
            <Suspense>
                <ActiveModelBanner />
            </Suspense>
            <ConversationComposer
                conversationId={conversationId}
                parentId={path.at(-1)?.message.id ?? null}
                characterName={conversation.characterName}
                rewrite={rewriteTarget}
                onCancelRewrite={() => setRewriteTarget(null)}
            />
        </Stack>
    );
};
