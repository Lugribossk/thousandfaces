import {Box, Button, Container, DialogActions, DialogContent, Divider, MenuItem, Typography} from "@mui/material";
import type {Selectable} from "kysely";
import React, {Suspense, useEffect, useState} from "react";
import {useTranslation} from "react-i18next";
import {useLocation, useParams} from "wouter";
import {useHistoryState} from "wouter/use-browser-location";

import type {Message} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {deleteUnusedAttachments} from "../../images/deleteUnusedAttachments.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {EllipsisVerticalIcon} from "../../ui/icons/Icons.tsx";
import {CharacterLayout} from "../CharacterLayout.tsx";
import {MemoriesDialog} from "../MemoriesDialog.tsx";

import {ActiveModelBanner} from "./ActiveModelBanner.tsx";
import {ContextFitBanner} from "./ContextFitBanner.tsx";
import {ContextUsage} from "./ContextUsage.tsx";
import {ConversationComposer} from "./ConversationComposer.tsx";
import {EditPromptDialog} from "./EditPromptDialog.tsx";
import {MessageList} from "./MessageList.tsx";
import {PromptInspectorDialog} from "./PromptInspectorDialog.tsx";
import {RememberConversationDialog} from "./RememberConversationDialog.tsx";
import {RenameConversationDialog} from "./RenameConversationDialog.tsx";
import {SpeechMenu} from "./SpeechMenu.tsx";
import {SummarizeDialog} from "./SummarizeDialog.tsx";
import {readConversation} from "./useNextPrompt.ts";

/** What a link to a conversation may leave in the history state, when opened from somewhere other than its character. */
export type ConversationPageState = {
    /** Where the back button goes instead of the character page. */
    backTo: string;
    /** Handed back to that page, so it can restore how it was left; opaque here. */
    backState?: unknown;
};

/**
 * The frame of a conversation: sidebar, header, dialogs and composer. Deliberately not subscribed to the message table,
 * which changes on every streamed chunk; the list and the context ring follow that on their own.
 */
export const ConversationPage: React.FunctionComponent = () => {
    const {conversationId} = useParams<{conversationId: string}>();
    const [, navigate] = useLocation();
    const db = useDb("character", "conversation", "persona");
    // For deleting, which touches tables that re-rendering on would mean following every streamed chunk.
    const writeDb = useDb();
    const llm = useLlm();
    const {t} = useTranslation();

    const {conversation, persona, names} = readConversation(db, conversationId);
    // Not while a reply is still coming in, which the recap would cut off.
    const canRemember = conversation.activeLeafId !== null && llm.generation?.conversationId !== conversationId;
    // Opened from a list other than the character's, like the conversations page, back returns there as it was left.
    const opened = useHistoryState<ConversationPageState | null>();
    const backTo = opened?.backTo ?? `/characters/${conversation.characterId}`;

    const [renaming, setRenaming] = useState(false);
    const [showingMemories, setShowingMemories] = useState(false);
    const [inspectingPrompt, setInspectingPrompt] = useState(false);
    const [summarizing, setSummarizing] = useState(false);
    const [remembering, setRemembering] = useState(false);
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

    /**
     * The messages and their memories go with it through the cascading foreign keys. The images attached to the messages
     * are not reached by the cascade, so they go separately.
     */
    const deleteConversation = () => {
        if (llm.generation?.conversationId === conversationId) {
            llm.stop();
        }
        const attachedImageIds = writeDb
            .findAll(
                writeDb.query
                    .selectFrom("message")
                    .select("attachmentImageId")
                    .where("conversationId", "=", conversationId)
                    .where("attachmentImageId", "is not", null)
            )
            .map(row => row.attachmentImageId!);
        // Leave first, so the page is not rendered against a row that is gone.
        navigate(backTo, {state: opened?.backState});
        using tx = writeDb.transaction();
        writeDb.run(writeDb.query.deleteFrom("conversation").where("id", "=", conversationId));
        deleteUnusedAttachments(writeDb, attachedImageIds);
        tx.commit();
        writeDb.sqlite.exec("PRAGMA incremental_vacuum");
    };

    const openSummarize = () => setSummarizing(true);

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
            <PageHeader title={conversation.name}>
                <Suspense>
                    <ContextUsage conversationId={conversationId} onSummarize={openSummarize} />
                </Suspense>
                <SpeechMenu conversationId={conversationId} />
                <DropdownButton icon={<EllipsisVerticalIcon />} align="end" data-testid="conversation-menu">
                    <MenuItem onClick={() => setShowingMemories(true)} data-testid="show-memories">
                        {t("conversation.menu.memories")}
                    </MenuItem>
                    <MenuItem
                        onClick={() => setRemembering(true)}
                        disabled={!canRemember}
                        data-testid="remember-conversation"
                    >
                        {t("conversation.remember.title")}
                    </MenuItem>
                    <MenuItem onClick={openSummarize} data-testid="summarize">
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
                <PromptInspectorDialog conversationId={conversationId} onClose={() => setInspectingPrompt(false)} />
            )}
            {summarizing && <SummarizeDialog conversationId={conversationId} onClose={() => setSummarizing(false)} />}
            {remembering && (
                <RememberConversationDialog conversationId={conversationId} onClose={() => setRemembering(false)} />
            )}
            {editingPrompt && <EditPromptDialog conversation={conversation} onClose={() => setEditingPrompt(false)} />}
            {renaming && (
                <RenameConversationDialog
                    conversationId={conversationId}
                    name={conversation.name}
                    language={conversation.language}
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
            <MessageList
                conversationId={conversationId}
                names={names}
                onRewrite={setRewriteTarget}
                onSummarize={openSummarize}
            />
            <Divider />
            {/* Both show nothing until the model is known, and stay out of the way when all is fine. */}
            <Suspense>
                <ActiveModelBanner />
                <ContextFitBanner conversationId={conversationId} onSummarize={openSummarize} />
            </Suspense>
            {/* The hidden overflow lets flex shrink this below its content, which a long message list would. */}
            <Box sx={{px: 2, overflow: "hidden", scrollbarGutter: "stable", flexShrink: 0}}>
                <Container maxWidth="md" disableGutters>
                    <ConversationComposer
                        conversationId={conversationId}
                        parentId={conversation.activeLeafId}
                        characterName={conversation.characterName}
                        rewrite={rewriteTarget}
                        onCancelRewrite={() => setRewriteTarget(null)}
                    />
                </Container>
            </Box>
        </CharacterLayout>
    );
};
