import {
    Alert,
    Button,
    Card,
    CardActionArea,
    CardContent,
    DialogActions,
    DialogContent,
    MenuItem,
    Typography
} from "@mui/material";
import {useState} from "react";
import {useLocation, useParams} from "wouter";

import {exportCharacterCard} from "../../characters/characterCard.ts";
import {errorMessage} from "../../data/errors.ts";
import {formatDbTimestamp} from "../../data/timestamps.ts";
import {useDb} from "../../db/useDb.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {EmptyState} from "../../ui/EmptyState.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {EllipsisVerticalIcon, PencilIcon, PlusIcon} from "../../ui/icons/Icons.tsx";
import {CharacterLayout} from "../CharacterLayout.tsx";

/** One character: its conversations beside its portrait, with the card export in the menu. */
export const CharacterPage = () => {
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
        "message"
    );
    const llm = useLlm();
    const [, navigate] = useLocation();
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState<string | undefined>(undefined);
    const [confirmingDelete, setConfirmingDelete] = useState(false);

    const character = db.findUnique(
        db.query
            .selectFrom("character")
            .leftJoin("image", "image.id", "character.avatarImageId")
            .selectAll("character")
            .select("image.mimeType as avatarMimeType")
            .where("character.id", "=", characterId)
    );
    const conversations = db.findAll(
        db.query
            .selectFrom("conversation")
            .selectAll()
            .where("characterId", "=", characterId)
            .orderBy("createdAt", "desc")
    );
    // Only the messages on each conversation's active branch count, not the swiped-away alternatives. Walking up from
    // the leaf in SQL avoids loading every message of every conversation just to count them.
    const messageCounts = new Map(
        db
            .findAll(
                db.query
                    .withRecursive("path(conversationId, id, parentId)", qb =>
                        qb
                            .selectFrom("conversation")
                            .innerJoin("message", "message.id", "conversation.activeLeafId")
                            .select(["conversation.id as conversationId", "message.id", "message.parentId"])
                            .where("conversation.characterId", "=", characterId)
                            .unionAll(step =>
                                step
                                    .selectFrom("path")
                                    .innerJoin("message", "message.id", "path.parentId")
                                    .select(["path.conversationId", "message.id", "message.parentId"])
                            )
                    )
                    .selectFrom("path")
                    .select(["path.conversationId", eb => eb.fn.countAll<number>().as("count")])
                    .groupBy("path.conversationId")
            )
            .map(({conversationId, count}) => [conversationId, count])
    );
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
        navigate("/");
        using tx = db.transaction();
        if (imageIds.length > 0) {
            db.run(db.query.deleteFrom("image").where("id", "in", imageIds));
        }
        db.run(db.query.deleteFrom("character").where("id", "=", characterId));
        tx.commit();
    };

    const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

    const exportCard = async () => {
        setExporting(true);
        setExportError(undefined);
        try {
            await window.files.saveFile({
                title: "Export character card",
                filters: [{name: "Character card", extensions: ["png"]}],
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
        <CharacterLayout character={character} backTo="/" linkFacts>
            <PageHeader title="Conversations" variant="h3">
                <DropdownButton
                    icon={<EllipsisVerticalIcon />}
                    align="end"
                    loading={exporting}
                    data-testid="character-menu"
                >
                    <MenuItem onClick={() => void exportCard()} disabled={!canExport} data-testid="export-character">
                        {canExport ? "Export character card" : "Export character card (needs a PNG avatar)"}
                    </MenuItem>
                    <MenuItem onClick={() => setConfirmingDelete(true)} data-testid="delete-character">
                        Delete character
                    </MenuItem>
                </DropdownButton>
                <Button
                    variant="outlined"
                    startIcon={<PencilIcon />}
                    href={`/characters/${characterId}/edit`}
                    data-testid="edit-character"
                >
                    Edit
                </Button>
                <Button
                    variant="contained"
                    startIcon={<PlusIcon />}
                    href={`/characters/${characterId}/new`}
                    data-testid="new-conversation"
                >
                    New conversation
                </Button>
            </PageHeader>
            {exportError && (
                <Alert severity="error" onClose={() => setExportError(undefined)} data-testid="export-error">
                    {exportError}
                </Alert>
            )}
            {confirmingDelete && (
                <DialogWithClose
                    title={`Delete ${character.name}`}
                    onClose={() => setConfirmingDelete(false)}
                    testId="delete-character-dialog"
                >
                    <DialogContent>
                        <Typography gutterBottom>
                            {`This permanently deletes ${character.name} and everything that belongs to the character:`}
                        </Typography>
                        <Typography component="ul" sx={{pl: 3, my: 1}}>
                            <li>{`${plural(conversations.length, "conversation")} with all of their messages`}</li>
                            <li>{memoryCount === 1 ? "1 memory" : `${memoryCount} memories`}</li>
                            <li>{`${plural(imageCount, "image")}, including the avatar and attachments`}</li>
                        </Typography>
                        <Typography gutterBottom>
                            Lorebooks are kept, since other characters can use them. There is no undo; export the
                            character card first if you may want it back.
                        </Typography>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setConfirmingDelete(false)}>Cancel</Button>
                        <Button
                            variant="contained"
                            color="error"
                            onClick={deleteCharacter}
                            data-testid="confirm-delete-character"
                        >
                            Delete everything
                        </Button>
                    </DialogActions>
                </DialogWithClose>
            )}
            {conversations.length === 0 && <EmptyState>No conversations yet.</EmptyState>}
            {conversations.length > 0 && (
                <ScrollArea spacing={2} padding={2} maxWidth="md" data-testid="conversation-list">
                    {conversations.map(conversation => {
                        const count = messageCounts.get(conversation.id) ?? 0;
                        return (
                            <Card key={conversation.id}>
                                <CardActionArea href={`/conversations/${conversation.id}`}>
                                    <CardContent sx={{py: 1.5}}>
                                        <Typography variant="subtitle1" noWrap sx={{lineHeight: 1.3}}>
                                            {conversation.name}
                                        </Typography>
                                        <Typography variant="body2" color="text.secondary" noWrap>
                                            {`${formatDbTimestamp(conversation.createdAt)} · ${count} ${count === 1 ? "message" : "messages"}`}
                                        </Typography>
                                    </CardContent>
                                </CardActionArea>
                            </Card>
                        );
                    })}
                </ScrollArea>
            )}
        </CharacterLayout>
    );
};
