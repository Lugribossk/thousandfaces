import {Button, Chip, Container, DialogActions, DialogContent, Divider, Stack, Typography} from "@mui/material";
import type {Selectable} from "kysely";
import React, {Fragment, useRef, useState} from "react";
import {useTranslation} from "react-i18next";

import {dbNow} from "../../data/timestamps.ts";
import type {Message} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {deleteUnusedAttachments} from "../../images/deleteUnusedAttachments.ts";
import {useActiveTtsStore} from "../../llm/tts/useActiveTts.ts";
import {useTts} from "../../llm/tts/useTts.ts";
import {useLlm} from "../../llm/useLlm.ts";
import type {MacroNames} from "../../prompt/macros.ts";
import {MessageTree} from "../../prompt/messageTree.ts";
import {activeSummary} from "../../prompt/summaries.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {ScrollTextIcon} from "../../ui/icons/Icons.tsx";

import {type MessageActions, MessageBubble, noMemories} from "./MessageBubble.tsx";
import {useFollowTail} from "./useFollowTail.ts";

/**
 * The active branch of the conversation as bubbles, following the streamed reply. The only part of the page that reads
 * the message table, so the header, sidebar and composer around it are left alone while a reply streams in.
 */
export const MessageList: React.FunctionComponent<{
    conversationId: string;
    names: MacroNames;
    /** Puts the composer into rewrite mode for the message. */
    onRewrite: (message: Selectable<Message>) => void;
    /** Opens the summarize dialog, from the divider under the summarized messages. */
    onSummarize: () => void;
}> = ({conversationId, names, onRewrite, onSummarize}) => {
    const db = useDb("conversation", "image", "memory", "message", "summary");
    const llm = useLlm();
    const tts = useTts();
    const [confirmingDelete, setConfirmingDelete] = useState<Selectable<Message> | null>(null);
    // Through the store rather than the setting table, which the volume slider writes on every step.
    const canSpeak = useActiveTtsStore().connection() !== undefined;
    const {t} = useTranslation();

    const {activeLeafId} = db.findUnique(
        db.query.selectFrom("conversation").select("activeLeafId").where("id", "=", conversationId)
    );
    const tree = new MessageTree(
        db.findAll(db.query.selectFrom("message").selectAll().where("conversationId", "=", conversationId))
    );
    const path = tree.activePath(activeLeafId);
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
    // The summary's anchor places the divider showing what the model still reads in full.
    const summaryAnchorId = activeLeafId ? activeSummary(db, conversationId, activeLeafId)?.anchorMessageId : undefined;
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

    /**
     * Removes the message and its descendants through the cascading foreign key, moving the leaf to what is left. The
     * images attached to them are not reached by the cascade, so they go separately.
     */
    const deleteMessage = (message: Selectable<Message>) => {
        const leaf = tree.leafAfterDeleting(message.id);
        const attachedImageIds = tree
            .subtree(message.id)
            .flatMap(removed => (removed.attachmentImageId === null ? [] : [removed.attachmentImageId]));
        using tx = db.transaction();
        db.run(db.query.deleteFrom("message").where("id", "=", message.id));
        db.run(
            db.query
                .updateTable("conversation")
                .set({activeLeafId: leaf?.id ?? null})
                .where("id", "=", conversationId)
        );
        deleteUnusedAttachments(db, attachedImageIds);
        tx.commit();
        if (attachedImageIds.length > 0) {
            db.sqlite.exec("PRAGMA incremental_vacuum");
        }
    };

    /** Asks first when messages below would go too, since they may include other branches that are out of sight. */
    const requestDelete = (message: Selectable<Message>) => {
        if (tree.subtree(message.id).length > 1) {
            setConfirmingDelete(message);
        } else {
            deleteMessage(message);
        }
    };

    // Refreshed every render so the memoized bubbles always reach the handlers closing over the current tree.
    const actions = useRef<MessageActions>({
        swipe: swipeTo,
        regenerate: () => {},
        delete: requestDelete,
        edit: editMessage,
        rewrite: () => {},
        continue: () => {},
        speak: () => {},
        stopSpeaking: () => {}
    });
    actions.current = {
        swipe: swipeTo,
        // A user turn is answered directly; an assistant turn's alternative hangs off the user turn before it.
        regenerate: (message, activate) =>
            void llm.reply(message.role === "user" ? message.id : message.parentId!, {activate}),
        delete: requestDelete,
        edit: editMessage,
        rewrite: onRewrite,
        continue: message => void llm.continue(message.id),
        speak: message => tts.speak(message.id),
        stopSpeaking: () => tts.stop()
    };

    return (
        <>
            {confirmingDelete && (
                <DialogWithClose
                    title={t("message.delete.title")}
                    onClose={() => setConfirmingDelete(null)}
                    testId="delete-message-dialog"
                >
                    <DialogContent>
                        <Typography>
                            {t("message.delete.body", {count: tree.subtree(confirmingDelete.id).length - 1})}
                        </Typography>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setConfirmingDelete(null)}>{t("common.cancel")}</Button>
                        <Button
                            variant="contained"
                            color="error"
                            disabled={busy}
                            onClick={() => {
                                deleteMessage(confirmingDelete);
                                setConfirmingDelete(null);
                            }}
                            data-testid="confirm-delete-message"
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
                                    canSpeak={canSpeak}
                                    speaking={tts.status?.messageId === entry.message.id && !tts.status.error}
                                    speechError={
                                        tts.status?.messageId === entry.message.id ? tts.status.error : undefined
                                    }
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
                                            onClick={onSummarize}
                                            data-testid="summary-divider"
                                        />
                                    </Divider>
                                )}
                            </Fragment>
                        ))}
                    </Stack>
                </Container>
            </ScrollArea>
        </>
    );
};
