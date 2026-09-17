import {Button, DialogContent, IconButton, Stack, Tooltip, Typography} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";

import {useDb} from "../db/useDb.ts";
import {activeMemories, startingMemories} from "../prompt/memories.ts";
import {DialogWithClose} from "../ui/DialogWithClose.tsx";
import {FieldRow} from "../ui/form/FieldRow.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {PlusIcon, Trash2Icon} from "../ui/icons/Icons.tsx";

/**
 * Every memory the character has, grouped by the conversation it was saved in, editable in place. Memories on branches
 * that were swiped away are still listed, marked as not applying, since editing them back into play is a way to fix a
 * lost fact.
 */
export const MemoriesDialog: React.FunctionComponent<{
    characterId: string;
    characterName: string;
    /** The conversation the dialog was opened from, whose memories are listed first. None from the character page. */
    conversationId?: string;
    onClose: () => void;
}> = ({characterId, characterName, conversationId, onClose}) => {
    const db = useDb("conversation", "memory", "message");
    const [draft, setDraft] = useState("");
    const {t} = useTranslation();

    const memories = db.findAll(
        db.query
            .selectFrom("memory")
            .leftJoin("message", "message.id", "memory.sourceMessageId")
            .leftJoin("conversation", "conversation.id", "message.conversationId")
            .selectAll("memory")
            .select(["conversation.id as conversationId", "conversation.name as conversationName"])
            .where("memory.characterId", "=", characterId)
            .orderBy("memory.createdAt")
            .orderBy("memory.id")
    );
    // Which memories are in play: for a conversation those along its active branch, otherwise those a new one would get.
    const applying = new Set(
        (conversationId
            ? activeMemories(
                  db,
                  characterId,
                  conversationId,
                  db.findUnique(
                      db.query.selectFrom("conversation").select("activeLeafId").where("id", "=", conversationId)
                  ).activeLeafId ?? ""
              )
            : startingMemories(db, characterId)
        ).map(memory => memory.id)
    );

    // This conversation first, then the others by name, then the ones added by hand.
    const groups = new Map<string, {title: string; memories: typeof memories}>();
    const groupOf = (memory: (typeof memories)[number]) => {
        if (memory.sourceMessageId === null) {
            return {key: "hand", title: t("memories.addedByHand")};
        }
        if (conversationId && memory.conversationId === conversationId) {
            return {key: "here", title: t("memories.thisConversation")};
        }
        return {
            key: memory.conversationId ?? "gone",
            title: memory.conversationName ?? t("memories.deletedConversation")
        };
    };
    for (const memory of memories) {
        const {key, title} = groupOf(memory);
        const group = groups.get(key) ?? {title, memories: []};
        group.memories.push(memory);
        groups.set(key, group);
    }
    // This conversation first, then the other conversations, then the ones added by hand.
    const groupRank: Record<string, number> = {here: 0, hand: 2};
    const ordered = [...groups.entries()].sort(
        ([a, groupA], [b, groupB]) =>
            (groupRank[a] ?? 1) - (groupRank[b] ?? 1) || groupA.title.localeCompare(groupB.title)
    );

    const update = (id: string, content: string) =>
        db.run(db.query.updateTable("memory").set({content}).where("id", "=", id));
    const remove = (id: string) => db.run(db.query.deleteFrom("memory").where("id", "=", id));
    const add = () => {
        const content = draft.trim();
        if (content === "") {
            return;
        }
        db.run(db.query.insertInto("memory").values({characterId, content, sourceMessageId: null}));
        setDraft("");
    };

    return (
        <DialogWithClose
            title={t("memories.title", {name: characterName})}
            onClose={onClose}
            maxWidth="md"
            testId="memories"
        >
            <DialogContent>
                <Stack spacing={3}>
                    {memories.length === 0 && <Typography color="text.secondary">{t("memories.empty")}</Typography>}
                    {ordered.map(([key, group]) => (
                        <Stack key={key} spacing={1} data-testid="memory-group">
                            <Typography variant="caption" color="text.secondary">
                                {group.title}
                            </Typography>
                            {group.memories.map(memory => (
                                <Stack key={memory.id} direction="row" spacing={1} sx={{alignItems: "flex-start"}}>
                                    <TextField
                                        value={memory.content}
                                        onChange={content => update(memory.id, content)}
                                        helperText={
                                            memory.sourceMessageId !== null && !applying.has(memory.id)
                                                ? t("memories.notApplying")
                                                : undefined
                                        }
                                        multiline
                                        fullWidth
                                        testId="memory"
                                    />
                                    <Tooltip title={t("memories.forget")}>
                                        <IconButton onClick={() => remove(memory.id)} data-testid="forget-memory">
                                            <Trash2Icon />
                                        </IconButton>
                                    </Tooltip>
                                </Stack>
                            ))}
                        </Stack>
                    ))}
                    <FieldRow>
                        <TextField
                            placeholder={t("memories.placeholder")}
                            value={draft}
                            onChange={setDraft}
                            onSubmit={add}
                            multiline
                            fullWidth
                            testId="new-memory"
                        />
                        <Button
                            variant="outlined"
                            startIcon={<PlusIcon />}
                            onClick={add}
                            disabled={draft.trim() === ""}
                            sx={{flexShrink: 0}}
                            data-testid="add-memory"
                        >
                            {t("common.add")}
                        </Button>
                    </FieldRow>
                </Stack>
            </DialogContent>
        </DialogWithClose>
    );
};
