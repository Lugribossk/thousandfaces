import {
    Box,
    Button,
    Container,
    DialogActions,
    DialogContent,
    Divider,
    MenuItem,
    Stack,
    Typography
} from "@mui/material";
import type {Selectable} from "kysely";
import {Suspense, useEffect, useRef, useState} from "react";
import {useLocation, useParams} from "wouter";

import {dbNow} from "../../data/timestamps.ts";
import type {Message} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {fallbackUserName, type MacroNames} from "../../prompt/macros.ts";
import {MessageTree} from "../../prompt/messageTree.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {EllipsisVerticalIcon} from "../../ui/icons/Icons.tsx";
import {CharacterLayout} from "../CharacterLayout.tsx";
import {MemoriesDialog} from "../MemoriesDialog.tsx";

import {ActiveModelBanner} from "./ActiveModelBanner.tsx";
import {ContextUsage} from "./ContextUsage.tsx";
import {ConversationComposer} from "./ConversationComposer.tsx";
import {EditPromptDialog} from "./EditPromptDialog.tsx";
import {type MessageActions, MessageBubble, noMemories} from "./MessageBubble.tsx";
import {PromptInspectorDialog} from "./PromptInspectorDialog.tsx";
import {RenameConversationDialog} from "./RenameConversationDialog.tsx";
import {useFollowTail} from "./useFollowTail.ts";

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
            .select([
                "character.name as characterName",
                "character.subtitle as characterSubtitle",
                "character.avatarImageId as characterAvatarImageId"
            ])
            .where("conversation.id", "=", conversationId)
    );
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
        <CharacterLayout
            character={{
                id: conversation.characterId,
                name: conversation.characterName,
                subtitle: conversation.characterSubtitle,
                avatarImageId: conversation.characterAvatarImageId
            }}
            persona={{name: names.user, avatarImageId: persona?.avatarImageId ?? null}}
            backTo={`/characters/${conversation.characterId}`}
        >
            <PageHeader title={conversation.name} variant="h3">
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
                    <MenuItem onClick={() => setEditingPrompt(true)} data-testid="edit-prompt">
                        Edit prompt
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
            {editingPrompt && <EditPromptDialog conversation={conversation} onClose={() => setEditingPrompt(false)} />}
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
                    </Stack>
                </Container>
            </ScrollArea>
            <Divider />
            {/* Shows nothing until the model is known, and stays out of the way when it is fine. */}
            <Suspense>
                <ActiveModelBanner />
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
