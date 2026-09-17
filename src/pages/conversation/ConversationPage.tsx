import {
    Box,
    Button,
    Chip,
    Container,
    DialogActions,
    DialogContent,
    Divider,
    MenuItem,
    Stack,
    Typography
} from "@mui/material";
import type {Selectable} from "kysely";
import React, {Fragment, Suspense, useEffect, useRef, useState} from "react";
import {useTranslation} from "react-i18next";
import {useLocation, useParams} from "wouter";
import {useHistoryState} from "wouter/use-browser-location";

import {dbNow} from "../../data/timestamps.ts";
import type {Message} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {promptInputs} from "../../prompt/conversationPrompt.ts";
import {fallbackUserName, type MacroNames} from "../../prompt/macros.ts";
import {MessageTree} from "../../prompt/messageTree.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {EllipsisVerticalIcon, ScrollTextIcon} from "../../ui/icons/Icons.tsx";
import {CharacterLayout} from "../CharacterLayout.tsx";
import {MemoriesDialog} from "../MemoriesDialog.tsx";

import {ActiveModelBanner} from "./ActiveModelBanner.tsx";
import {ContextFitBanner} from "./ContextFitBanner.tsx";
import {ContextUsage} from "./ContextUsage.tsx";
import {ConversationComposer} from "./ConversationComposer.tsx";
import {EditPromptDialog} from "./EditPromptDialog.tsx";
import {type MessageActions, MessageBubble, noMemories} from "./MessageBubble.tsx";
import {PromptInspectorDialog} from "./PromptInspectorDialog.tsx";
import {RenameConversationDialog} from "./RenameConversationDialog.tsx";
import {SummarizeDialog} from "./SummarizeDialog.tsx";
import {useFollowTail} from "./useFollowTail.ts";
import type {NextPromptSource} from "./useNextPrompt.ts";

/** What a link to a conversation may leave in the history state, when opened from somewhere other than its character. */
export type ConversationPageState = {
    /** Where the back button goes instead of the character page. */
    backTo: string;
    /** Handed back to that page, so it can restore how it was left; opaque here. */
    backState?: unknown;
};

export const ConversationPage: React.FunctionComponent = () => {
    const {conversationId} = useParams<{conversationId: string}>();
    const [, navigate] = useLocation();
    const db = useDb(
        "character",
        "characterImage",
        "characterLorebook",
        "conversation",
        "loreEntry",
        "memory",
        "message",
        "persona",
        "summary"
    );
    const llm = useLlm();
    const {t} = useTranslation();

    const conversation = db.findUnique(
        db.query
            .selectFrom("conversation")
            .innerJoin("character", "character.id", "conversation.characterId")
            .selectAll("conversation")
            .select([
                "character.name as characterName",
                "character.subtitle as characterSubtitle",
                "character.avatarImageId as characterAvatarImageId"
            ])
            .where("conversation.id", "=", conversationId)
    );
    // Opened from a list other than the character's, like the conversations page, back returns there as it was left.
    const opened = useHistoryState<ConversationPageState | null>();
    const backTo = opened?.backTo ?? `/characters/${conversation.characterId}`;
    // Read live, so renaming the persona applies to old conversations too; a deleted one shows as User without an image.
    const persona =
        conversation.personaId === null
            ? undefined
            : db.findOne(
                  db.query
                      .selectFrom("persona")
                      .select(["name", "avatarImageId"])
                      .where("id", "=", conversation.personaId)
              );
    const names: MacroNames = {char: conversation.characterName, user: persona?.name ?? fallbackUserName};
    const tree = new MessageTree(
        db.findAll(db.query.selectFrom("message").selectAll().where("conversationId", "=", conversationId))
    );
    const path = tree.activePath(conversation.activeLeafId);
    const messages = path.map(entry => entry.message);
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
    // Gathered once here rather than in each of the ring, the banner and the dialogs, since they all re-render per
    // streamed update. The summary's anchor also places the divider showing what the model still reads in full.
    const nextPrompt: NextPromptSource = {
        conversation,
        names,
        path: messages,
        inputs: promptInputs(db, conversation, conversation.activeLeafId ?? undefined)
    };
    const summaryAnchorId = nextPrompt.inputs.summary?.anchorMessageId;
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
                .values({
                    conversationId,
                    role: "user",
                    parentId: message.parentId,
                    content,
                    attachmentImageId: message.attachmentImageId,
                    completedAt: dbNow
                })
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
    const [summarizing, setSummarizing] = useState(false);
    const [editingPrompt, setEditingPrompt] = useState(false);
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
        navigate(backTo, {state: opened?.backState});
        db.run(db.query.deleteFrom("conversation").where("id", "=", conversationId));
        db.sqlite.exec("PRAGMA incremental_vacuum");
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
        <CharacterLayout
            character={{
                id: conversation.characterId,
                name: conversation.characterName,
                subtitle: conversation.characterSubtitle,
                avatarImageId: conversation.characterAvatarImageId
            }}
            persona={{name: names.user, avatarImageId: persona?.avatarImageId ?? null}}
            backTo={backTo}
            backState={opened?.backState}
        >
            <PageHeader title={conversation.name} variant="h3">
                <Suspense>
                    <ContextUsage prompt={nextPrompt} onSummarize={() => setSummarizing(true)} />
                </Suspense>
                <DropdownButton icon={<EllipsisVerticalIcon />} align="end" data-testid="conversation-menu">
                    <MenuItem onClick={() => setShowingMemories(true)} data-testid="show-memories">
                        {t("conversation.menu.memories")}
                    </MenuItem>
                    <MenuItem onClick={() => setSummarizing(true)} data-testid="summarize">
                        {t("conversation.summarize.title")}
                    </MenuItem>
                    <MenuItem onClick={() => setInspectingPrompt(true)} data-testid="inspect-prompt">
                        {t("conversation.menu.inspectPrompt")}
                    </MenuItem>
                    <MenuItem onClick={() => setEditingPrompt(true)} data-testid="edit-prompt">
                        {t("conversation.editPrompt.title")}
                    </MenuItem>
                    <MenuItem onClick={() => setRenaming(true)} data-testid="rename-conversation">
                        {t("conversation.rename.title")}
                    </MenuItem>
                    <MenuItem onClick={() => setConfirmingDelete(true)} data-testid="delete-conversation">
                        {t("conversation.delete.title")}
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
                <PromptInspectorDialog prompt={nextPrompt} onClose={() => setInspectingPrompt(false)} />
            )}
            {summarizing && <SummarizeDialog prompt={nextPrompt} onClose={() => setSummarizing(false)} />}
            {editingPrompt && <EditPromptDialog conversation={conversation} onClose={() => setEditingPrompt(false)} />}
            {renaming && (
                <RenameConversationDialog
                    conversationId={conversationId}
                    name={conversation.name}
                    language={conversation.language}
                    names={names}
                    messages={messages}
                    onClose={() => setRenaming(false)}
                />
            )}
            {confirmingDelete && (
                <DialogWithClose
                    title={t("conversation.delete.title")}
                    onClose={() => setConfirmingDelete(false)}
                    testId="delete-conversation-dialog"
                >
                    <DialogContent>
                        <Typography>{t("conversation.delete.body", {name: conversation.name})}</Typography>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setConfirmingDelete(false)}>{t("common.cancel")}</Button>
                        <Button
                            variant="contained"
                            color="error"
                            onClick={deleteConversation}
                            data-testid="confirm-delete-conversation"
                        >
                            {t("common.delete")}
                        </Button>
                    </DialogActions>
                </DialogWithClose>
            )}
            <ScrollArea
                ref={tail.ref}
                onScroll={tail.onScroll}
                padding={2}
                sx={{scrollbarGutter: "stable"}}
                data-testid="messages"
            >
                <Container maxWidth="md" disableGutters>
                    <Stack spacing={0}>
                        {path.map(entry => (
                            <Fragment key={entry.message.id}>
                                <MessageBubble
                                    entry={entry}
                                    busy={busy}
                                    latest={entry === path.at(-1)}
                                    names={names}
                                    actions={actions}
                                    memories={memoriesByMessage.get(entry.message.id) ?? noMemories}
                                />
                                {entry.message.id === summaryAnchorId && (
                                    <Divider sx={{my: 1}}>
                                        <Chip
                                            icon={<ScrollTextIcon />}
                                            label={t("conversation.summarize.divider")}
                                            size="small"
                                            variant="outlined"
                                            onClick={() => setSummarizing(true)}
                                            data-testid="summary-divider"
                                        />
                                    </Divider>
                                )}
                            </Fragment>
                        ))}
                    </Stack>
                </Container>
            </ScrollArea>
            <Divider />
            {/* Both show nothing until the model is known, and stay out of the way when all is fine. */}
            <Suspense>
                <ActiveModelBanner />
                <ContextFitBanner prompt={nextPrompt} onSummarize={() => setSummarizing(true)} />
            </Suspense>
            {/* The hidden overflow lets flex shrink this below its content, which a long message list would. */}
            <Box sx={{px: 2, overflow: "hidden", scrollbarGutter: "stable", flexShrink: 0}}>
                <Container maxWidth="md" disableGutters>
                    <ConversationComposer
                        conversationId={conversationId}
                        parentId={path.at(-1)?.message.id ?? null}
                        characterName={conversation.characterName}
                        rewrite={rewriteTarget}
                        onCancelRewrite={() => setRewriteTarget(null)}
                    />
                </Container>
            </Box>
        </CharacterLayout>
    );
};
