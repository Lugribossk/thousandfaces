import type {Selectable} from "kysely";
import {memo, type RefObject, Suspense, use, useRef, useState} from "react";
import {useLocation, useParams} from "wouter";

import {defaultUserName, type MacroNames, resolveMacros} from "../data/macros.ts";
import {MessageTree, type PathEntry} from "../data/messageTree.ts";
import {dbNow} from "../data/timestamps.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import type {Message} from "../db/schema.ts";
import {useLlm} from "../llm/LlmProvider.ts";
import {Box} from "../ui/Box.tsx";
import {CircularProgress} from "../ui/CircularProgress.tsx";
import {Divider} from "../ui/Divider.tsx";
import {LoadingIndicator} from "../ui/LoadingIndicator.tsx";
import {Paper} from "../ui/Paper.tsx";
import {Popover} from "../ui/Popover.tsx";
import {Stack} from "../ui/Stack.tsx";
import {Tooltip} from "../ui/Tooltip.tsx";
import {Typography} from "../ui/Typography.tsx";
import {VirtualList} from "../ui/VirtualList.tsx";
import {IconButton} from "../ui/button/IconButton.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {
    ArrowLeftIcon,
    CheckIcon,
    ChevronLeftIcon,
    ChevronRightIcon,
    PencilIcon,
    RefreshCwIcon,
    Trash2Icon,
    XIcon
} from "../ui/icons/Icons.tsx";
import {useTheme} from "../ui/theme/ThemeProvider.tsx";
import type {Sx} from "../ui/theme/sx.ts";

import {Avatar} from "./Avatar.tsx";
import {Composer} from "./Composer.tsx";
import {MessageText} from "./MessageText.tsx";

/** What the page does when a message's controls are used. */
type MessageActions = {
    swipe: (sibling: Selectable<Message>) => void;
    regenerate: (message: Selectable<Message>) => void;
    delete: (message: Selectable<Message>) => void;
    edit: (message: Selectable<Message>, content: string) => void;
};

type MessageBubbleProps = {
    entry: PathEntry;
    /** Disables the controls, since only one reply is generated at a time. */
    busy: boolean;
    /** The last message shows its controls in full, the others dim them until hovered. */
    latest: boolean;
    /** For showing the name macros resolved. The stored text keeps them. */
    characterName: string;
    /** Behind a ref so the bubbles can be memoized while the handlers still see the current page state. */
    actions: RefObject<MessageActions>;
};

/**
 * The rows come back from the database as new objects on every render, so memoizing on identity would never hit. This
 * compares what the bubble shows instead, so a streaming update only re-renders the bubble that changed.
 */
const sameBubble = (a: MessageBubbleProps, b: MessageBubbleProps): boolean =>
    a.busy === b.busy &&
    a.latest === b.latest &&
    a.characterName === b.characterName &&
    a.entry.index === b.entry.index &&
    a.entry.siblings.length === b.entry.siblings.length &&
    (Object.keys(a.entry.message) as (keyof Selectable<Message>)[]).every(
        key => a.entry.message[key] === b.entry.message[key]
    );

const MessageBubble = memo(function MessageBubble({
    entry: {message, siblings, index},
    busy,
    latest,
    characterName,
    actions
}: MessageBubbleProps) {
    const theme = useTheme();
    const names: MacroNames = {char: characterName, user: defaultUserName};
    const onSwipe = (sibling: Selectable<Message>) => actions.current.swipe(sibling);
    const onRegenerate = () => actions.current.regenerate(message);
    const onDelete = () => actions.current.delete(message);
    const onEdit = (content: string) => actions.current.edit(message, content);
    const [draft, setDraft] = useState<string | undefined>(undefined);
    const fromUser = message.role === "user";
    const pending = message.completedAt === null;
    // Nothing to show yet while the model is still thinking or connecting.
    const empty = message.content === null && message.thinking === null;
    // The greeting is the root of the conversation: nothing to regenerate it from, and deleting it would empty the tree.
    const isRoot = message.parentId === null;
    const canRegenerate = !fromUser && !isRoot;
    const editing = draft !== undefined;
    // Controls on older messages are kept quiet at the disabled opacity, lighting up on hover. Disabled ones already
    // have that opacity, so putting it on the enabled ones keeps the row even instead of compounding on a dimmed row.
    const dim = !latest && !editing;
    const quiet = (disabled: boolean): Sx =>
        dim && !disabled
            ? {opacity: theme.palette.action.disabledOpacity, hover: {opacity: 1, bgcolor: "action.hover"}}
            : {};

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
        <Box style={{gap: 0.25, width: "100%"}}>
            <Typography variant="caption" style={{fontWeight: theme.typography.fontWeightMedium}}>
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
                    testId={`message-${message.role}`}
                    style={{
                        py: 1,
                        px: 1.5,
                        gap: 0.5,
                        userSelect: "text",
                        // The user's messages sit flat on the page, the character's are raised.
                        ...(fromUser ? {bgcolor: "background.default"} : {})
                    }}
                >
                    {message.thinking !== null && (
                        <Typography variant="caption" color="text.secondary" testId="message-thinking">
                            {message.thinking}
                        </Typography>
                    )}
                    {message.content !== null && <MessageText text={resolveMacros(message.content, names)} />}
                    {pending && empty && <LoadingIndicator size={6} style={{height: 20}} testId="reply-pending" />}
                    {message.error !== null && (
                        <Typography variant="caption" color="error.main" testId="message-error">
                            {message.error}
                        </Typography>
                    )}
                </Paper>
            )}
            <Stack direction="row" style={{alignItems: "center", alignSelf: "flex-start"}} testId="message-controls">
                {editing && (
                    <>
                        <Tooltip title="Save">
                            <IconButton onClick={saveEdit} style={{p: 0.5}} testId="save-edit">
                                <CheckIcon size={16} color="text.secondary" />
                            </IconButton>
                        </Tooltip>
                        <Tooltip title="Cancel">
                            <IconButton onClick={() => setDraft(undefined)} style={{p: 0.5}} testId="cancel-edit">
                                <XIcon size={16} color="text.secondary" />
                            </IconButton>
                        </Tooltip>
                    </>
                )}
                {/* Swipe controls are shown even without alternatives so the other buttons stay put when one appears. */}
                {!editing && !isRoot && (
                    <>
                        <IconButton
                            onClick={() => onSwipe(siblings[index - 1]!)}
                            disabled={index === 0 || busy}
                            style={{p: 0.5, ...quiet(index === 0 || busy)}}
                            testId="swipe-previous"
                        >
                            <ChevronLeftIcon size={16} color="text.secondary" />
                        </IconButton>
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            style={dim ? {opacity: theme.palette.action.disabledOpacity} : {}}
                            testId="swipe-position"
                        >
                            {`${index + 1} / ${siblings.length}`}
                        </Typography>
                        <IconButton
                            onClick={() => onSwipe(siblings[index + 1]!)}
                            disabled={index === siblings.length - 1 || busy}
                            style={{p: 0.5, ...quiet(index === siblings.length - 1 || busy)}}
                            testId="swipe-next"
                        >
                            <ChevronRightIcon size={16} color="text.secondary" />
                        </IconButton>
                    </>
                )}
                {!editing && canRegenerate && (
                    <IconButton
                        onClick={onRegenerate}
                        disabled={busy}
                        style={{p: 0.5, ...quiet(busy)}}
                        testId="regenerate"
                    >
                        <RefreshCwIcon size={16} color="text.secondary" />
                    </IconButton>
                )}
                {!editing && (
                    <IconButton
                        onClick={() => setDraft(message.content ?? "")}
                        disabled={busy || pending}
                        style={{p: 0.5, ...quiet(busy || pending)}}
                        testId="edit-message"
                    >
                        <PencilIcon size={16} color="text.secondary" />
                    </IconButton>
                )}
                {!editing && !isRoot && (
                    <IconButton
                        onClick={onDelete}
                        disabled={busy}
                        // Set apart from the other controls so it is harder to hit by mistake.
                        style={{p: 0.5, ml: 2, ...quiet(busy)}}
                        testId="delete-message"
                    >
                        <Trash2Icon size={16} color="text.secondary" />
                    </IconButton>
                )}
            </Stack>
        </Box>
    );
}, sameBubble);

/** Rounds to thousands above that, e.g. 12.3k, since the exact count changes on every reply. */
const formatTokens = (tokens: number): string =>
    tokens < 1000 ? String(tokens) : `${(tokens / 1000).toFixed(tokens < 10000 ? 1 : 0)}k`;

/**
 * How full the model's context is, as a ring that opens a breakdown. Taken from the last reply on the visible branch that
 * reported its token usage: the prompt for the next reply will be roughly that reply's prompt plus the reply itself.
 */
const ContextUsage = ({path, prompt}: {path: PathEntry[]; prompt: string}) => {
    const theme = useTheme();
    const llm = useLlm();
    const active = use(llm.activeModel());
    const measuredIndex = path.findLastIndex(entry => entry.message.promptTokens !== null);
    if (active.contextWindow === undefined || measuredIndex === -1) {
        return null;
    }
    const measured = path[measuredIndex]!.message;
    const promptTokens = measured.promptTokens!;
    const used = promptTokens + (measured.completionTokens ?? 0);
    const fraction = Math.min(1, used / active.contextWindow);
    const nearlyFull = fraction > 0.9;

    // Providers only report the prompt as a whole, so the system prompt's share is estimated from its share of the text.
    const messageChars = path
        .slice(0, measuredIndex)
        .reduce((sum, entry) => sum + (entry.message.content?.length ?? 0), 0);
    const systemTokens = Math.round((promptTokens * prompt.length) / Math.max(1, prompt.length + messageChars));
    const conversationTokens = used - systemTokens;

    const segments: {label: string; tokens: number; color: string; estimate: boolean}[] = [
        {label: "System prompt", tokens: systemTokens, color: theme.palette.primary.dark, estimate: true},
        {label: "Conversation", tokens: conversationTokens, color: theme.palette.primary.light, estimate: true},
        {label: "Free", tokens: Math.max(0, active.contextWindow - used), color: theme.palette.divider, estimate: false}
    ];

    return (
        <Popover
            trigger={
                <IconButton testId="context-usage">
                    <CircularProgress value={fraction} color={nearlyFull ? "error.main" : "primary.main"} />
                </IconButton>
            }
            align="end"
            style={{gap: 1.5, width: 280}}
            testId="context-usage-panel"
        >
            <Box style={{gap: 0.25}}>
                <Typography variant="h3">Context usage</Typography>
                <Typography variant="caption">
                    {`${formatTokens(used)} of ${formatTokens(active.contextWindow)} tokens · ${Math.round(fraction * 100)}%`}
                </Typography>
            </Box>
            <Stack direction="row" style={{height: 8, borderRadius: 4, overflow: "hidden"}}>
                {segments.map(segment => (
                    <Box
                        key={segment.label}
                        style={{flexGrow: segment.tokens, flexBasis: 0, height: "100%", bgcolor: segment.color}}
                    />
                ))}
            </Stack>
            <Box style={{gap: 0.5}}>
                {segments.map(segment => (
                    <Stack key={segment.label} direction="row" spacing={1} style={{alignItems: "center"}}>
                        <Box style={{width: 8, height: 8, borderRadius: 4, bgcolor: segment.color}} />
                        <Typography variant="caption" style={{flexGrow: 1}}>
                            {segment.label}
                        </Typography>
                        <Typography variant="caption" color="text.primary">
                            {`${segment.estimate ? "~" : ""}${formatTokens(segment.tokens)}`}
                        </Typography>
                    </Stack>
                ))}
            </Box>
            <Typography variant="caption">
                Measured on the last reply. The split between the prompt and the conversation is estimated from their
                lengths.
            </Typography>
        </Popover>
    );
};

const ConversationComposer = ({conversationId, parentId}: {conversationId: string; parentId: string | null}) => {
    const db = useDb("conversation", "message");
    const llm = useLlm();

    // Only one reply is generated at a time, also across conversations.
    const busy = llm.generation !== undefined;
    const generatingHere = llm.generation?.conversationId === conversationId;

    /** Adds the message as a reply to the end of the active branch and starts generating the answer. */
    const send = (content: string) => {
        using tx = db.transaction();
        const {id} = db.run(
            db.query
                .insertInto("message")
                .values({conversationId, role: "user", parentId, content, completedAt: dbNow})
                .returning("id")
        );
        db.run(db.query.updateTable("conversation").set({activeLeafId: id}).where("id", "=", conversationId));
        tx.commit();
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

export const ConversationPage = () => {
    const {conversationId} = useParams<{conversationId: string}>();
    const db = useDb("character", "conversation", "message");
    const llm = useLlm();
    const [, navigate] = useLocation();

    const conversation = db.findUnique(
        db.query
            .selectFrom("conversation")
            .innerJoin("character", "character.id", "conversation.characterId")
            .selectAll("conversation")
            .select(["character.name as characterName", "character.avatarImageId as characterAvatarImageId"])
            .where("conversation.id", "=", conversationId)
    );
    const tree = new MessageTree(
        db.findAll(db.query.selectFrom("message").selectAll().where("conversationId", "=", conversationId))
    );
    const path = tree.activePath(conversation.activeLeafId);
    const busy = llm.generation !== undefined;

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

    // Refreshed every render so the memoized bubbles always reach the handlers closing over the current tree.
    const actions = useRef<MessageActions>({
        swipe: swipeTo,
        regenerate: () => {},
        delete: deleteMessage,
        edit: editMessage
    });
    actions.current = {
        swipe: swipeTo,
        regenerate: message => void llm.reply(message.parentId!),
        delete: deleteMessage,
        edit: editMessage
    };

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
                {/* Nothing is shown until the model is known, or if the connection fails, since the composer reports that. */}
                <Suspense>
                    <ContextUsage path={path} prompt={conversation.prompt} />
                </Suspense>
            </Stack>
            <Divider />
            <VirtualList
                spacing={1.5}
                alignment="bottom"
                followTail
                estimatedItemHeight={100}
                padding={2}
                testId="messages"
            >
                {path.map(entry => (
                    <MessageBubble
                        key={entry.message.id}
                        entry={entry}
                        busy={busy}
                        latest={entry === path.at(-1)}
                        characterName={conversation.characterName}
                        actions={actions}
                    />
                ))}
            </VirtualList>
            <Divider />
            <ConversationComposer conversationId={conversationId} parentId={path.at(-1)?.message.id ?? null} />
        </Box>
    );
};
