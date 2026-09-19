import {Alert, Button, DialogActions, DialogContent, MenuItem, Typography} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";
import {useLocation, useParams} from "wouter";
import {useHistoryState} from "wouter/use-browser-location";

import {exportCharacterCard} from "../../characters/characterCard.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {EmptyState} from "../../ui/EmptyState.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {EllipsisVerticalIcon, PencilIcon, PlusIcon} from "../../ui/icons/Icons.tsx";
import {CharacterLayout} from "../CharacterLayout.tsx";
import {ConversationList, findConversations} from "../ConversationList.tsx";

/** What a link to a character may leave in the history state, when opened from somewhere other than the character list. */
export type CharacterPageState = {
    /** Where the back button goes instead of the character list. */
    backTo: string;
    /** Handed back to that page, so it can restore how it was left; opaque here. */
    backState?: unknown;
};

/** One character: its conversations beside its portrait, with the card export in the menu. */
export const CharacterPage: React.FunctionComponent = () => {
    const {characterId} = useParams<{characterId: string}>();
    const db = useDb(
        "character",
        "characterImage",
        "characterLorebook",
        "conversation",
        "greeting",
        "image",
        "loreEntry",
        "lorebook",
        "memory",
        "message",
        "persona"
    );
    const llm = useLlm();
    const [, navigate] = useLocation();
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState<string | undefined>(undefined);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const {t} = useTranslation();

    // Opened from the character list, back returns there as it was left, with its search.
    const opened = useHistoryState<CharacterPageState | null>();
    const backTo = opened?.backTo ?? "/";

    const character = db.findUnique(
        db.query
            .selectFrom("character")
            .leftJoin("image", "image.id", "character.avatarImageId")
            .selectAll("character")
            .select("image.mimeType as avatarMimeType")
            .where("character.id", "=", characterId)
    );
    const conversations = findConversations(db, {characterId});
    // The card is embedded in the avatar, which only PNG can carry.
    const canExport = character.avatarMimeType === "image/png";

    const conversationIds = conversations.map(conversation => conversation.id);
    const {count: memoryCount} = db.findUnique(
        db.query
            .selectFrom("memory")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("characterId", "=", characterId)
    );
    /**
     * The images only this character uses: its avatar, its extra images, its greetings' pictures and what was attached in
     * its conversations.
     */
    const ownImageIds = (): string[] => {
        const extra = db.findAll(
            db.query.selectFrom("characterImage").select("imageId").where("characterId", "=", characterId)
        );
        const greetingImages = db.findAll(
            db.query
                .selectFrom("greeting")
                .select("imageId")
                .where("characterId", "=", characterId)
                .where("imageId", "is not", null)
        );
        const attached =
            conversationIds.length === 0
                ? []
                : db.findAll(
                      db.query
                          .selectFrom("message")
                          .select("attachmentImageId")
                          .where("conversationId", "in", conversationIds)
                          .where("attachmentImageId", "is not", null)
                  );
        return [
            ...(character.avatarImageId === null ? [] : [character.avatarImageId]),
            ...extra.map(row => row.imageId),
            ...greetingImages.map(row => row.imageId!),
            ...attached.map(row => row.attachmentImageId!)
        ];
    };
    const imageCount = ownImageIds().length;

    /**
     * Conversations, messages, memories and the links to lorebooks go with the character through the cascading foreign
     * keys; the image rows do not point at it, so they are removed first. Lorebooks stay, as other characters may share
     * them.
     */
    const deleteCharacter = () => {
        if (llm.generation && conversationIds.includes(llm.generation.conversationId)) {
            llm.stop();
        }
        const imageIds = ownImageIds();
        // Leave first, so the page is not rendered against a row that is gone.
        navigate(backTo, {state: opened?.backState});
        using tx = db.transaction();
        if (imageIds.length > 0) {
            db.run(db.query.deleteFrom("image").where("id", "in", imageIds));
        }
        db.run(db.query.deleteFrom("character").where("id", "=", characterId));
        tx.commit();
        db.sqlite.exec("PRAGMA incremental_vacuum");
    };

    const exportCard = async () => {
        setExporting(true);
        setExportError(undefined);
        try {
            await window.files.saveFile({
                title: t("character.exportDialogTitle"),
                filters: [{name: t("character.exportFileFilter"), extensions: ["png"]}],
                defaultName: `${character.name}.png`,
                data: exportCharacterCard(db, characterId)
            });
        } catch (error) {
            setExportError(errorMessage(error));
        } finally {
            setExporting(false);
        }
    };

    return (
        <CharacterLayout character={character} backTo={backTo} backState={opened?.backState} linkFacts>
            <PageHeader title={t("conversations.title")} variant="h3">
                <DropdownButton
                    icon={<EllipsisVerticalIcon />}
                    align="end"
                    loading={exporting}
                    data-testid="character-menu"
                >
                    <MenuItem onClick={() => void exportCard()} disabled={!canExport} data-testid="export-character">
                        {canExport ? t("character.exportCard") : t("character.exportCardNeedsPng")}
                    </MenuItem>
                    <MenuItem onClick={() => setConfirmingDelete(true)} data-testid="delete-character">
                        {t("character.deleteCharacter")}
                    </MenuItem>
                </DropdownButton>
                <Button
                    variant="outlined"
                    startIcon={<PencilIcon />}
                    href={`/characters/${characterId}/edit`}
                    data-testid="edit-character"
                >
                    {t("common.edit")}
                </Button>
                <Button
                    variant="contained"
                    startIcon={<PlusIcon />}
                    href={`/characters/${characterId}/new`}
                    data-testid="new-conversation"
                >
                    {t("conversation.new")}
                </Button>
            </PageHeader>
            {exportError && (
                <Alert severity="error" onClose={() => setExportError(undefined)} data-testid="export-error">
                    {exportError}
                </Alert>
            )}
            {confirmingDelete && (
                <DialogWithClose
                    title={t("character.delete.title", {name: character.name})}
                    onClose={() => setConfirmingDelete(false)}
                    testId="delete-character-dialog"
                >
                    <DialogContent>
                        <Typography gutterBottom>{t("character.delete.body", {name: character.name})}</Typography>
                        <Typography component="ul" sx={{pl: 3, my: 1}}>
                            <li>{t("character.delete.conversations", {count: conversations.length})}</li>
                            <li>{t("character.delete.memories", {count: memoryCount})}</li>
                            <li>{t("character.delete.images", {count: imageCount})}</li>
                        </Typography>
                        <Typography gutterBottom>{t("character.delete.lorebooksKept")}</Typography>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setConfirmingDelete(false)}>{t("common.cancel")}</Button>
                        <Button
                            variant="contained"
                            color="error"
                            onClick={deleteCharacter}
                            data-testid="confirm-delete-character"
                        >
                            {t("character.delete.confirm")}
                        </Button>
                    </DialogActions>
                </DialogWithClose>
            )}
            {conversations.length === 0 && <EmptyState>{t("conversations.empty")}</EmptyState>}
            {conversations.length > 0 && <ConversationList conversations={conversations} showCharacter={false} />}
        </CharacterLayout>
    );
};
