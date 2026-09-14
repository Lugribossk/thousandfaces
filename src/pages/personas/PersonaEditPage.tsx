import {Alert, Button, DialogActions, DialogContent, MenuItem, Stack, Typography} from "@mui/material";
import {useState} from "react";
import {useLocation, useParams} from "wouter";

import {useDb} from "../../db/useDb.ts";
import {imageFileFilters, storeImageFile} from "../../images/storeImageFile.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {EllipsisVerticalIcon, ImageIcon} from "../../ui/icons/Icons.tsx";
import {PortraitAvatar} from "../PortraitAvatar.tsx";

/** Creates or edits a persona, laid out like the character page. Nothing is written until saved, except images. */
export const PersonaEditPage = () => {
    // Without an id the page creates a new persona.
    const {personaId} = useParams<{personaId?: string}>();
    const db = useDb("conversation", "image", "persona");
    const [, navigate] = useLocation();
    const [pickingImage, setPickingImage] = useState(false);

    const persona = personaId
        ? db.findUnique(db.query.selectFrom("persona").selectAll().where("id", "=", personaId))
        : undefined;
    const originalImageId = persona?.avatarImageId ?? null;
    const {count: personaCount} = db.findUnique(
        db.query.selectFrom("persona").select(eb => eb.fn.countAll<number>().as("count"))
    );
    const isLastPersona = personaCount === 1;
    const {count: conversationCount} = db.findUnique(
        db.query
            .selectFrom("conversation")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("personaId", "=", personaId ?? "")
    );
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const backTo = "/personas";

    const form = useForm({
        initialValues: {
            name: persona?.name ?? "",
            description: persona?.description ?? "",
            avatarImageId: originalImageId
        },
        validate: {name: value => !value.trim() && "A name is required."},
        onSubmit: ({name, description, avatarImageId}) => {
            const values = {name: name.trim(), description, avatarImageId};
            if (!persona) {
                db.run(db.query.insertInto("persona").values(values));
            } else {
                db.run(db.query.updateTable("persona").set(values).where("id", "=", persona.id));
                if (originalImageId !== null && originalImageId !== avatarImageId) {
                    db.run(db.query.deleteFrom("image").where("id", "=", originalImageId));
                }
            }
            navigate(backTo, {replace: true});
        }
    });
    const {avatarImageId} = form.values;

    const pickImage = async () => {
        setPickingImage(true);
        try {
            const file = await window.files.openFile({title: "Choose an image", filters: imageFileFilters});
            if (file) {
                form.setValues({avatarImageId: storeImageFile(db, file.name, file.data)});
                // Images picked but replaced before saving are never used by anything.
                if (avatarImageId !== null && avatarImageId !== originalImageId) {
                    db.run(db.query.deleteFrom("image").where("id", "=", avatarImageId));
                }
            }
        } finally {
            setPickingImage(false);
        }
    };

    /** Drops an image picked on this visit, which nothing refers to until saved. */
    const discardPickedImage = () => {
        if (avatarImageId !== null && avatarImageId !== originalImageId) {
            db.run(db.query.deleteFrom("image").where("id", "=", avatarImageId));
        }
    };

    const cancel = () => {
        discardPickedImage();
        navigate(backTo, {replace: true});
    };

    // Conversations that used the persona keep going under the fallback name; the image goes with the row.
    const remove = () => {
        if (!persona) {
            return;
        }
        using tx = db.transaction();
        discardPickedImage();
        db.run(db.query.deleteFrom("persona").where("id", "=", persona.id));
        if (originalImageId !== null) {
            db.run(db.query.deleteFrom("image").where("id", "=", originalImageId));
        }
        tx.commit();
        navigate(backTo, {replace: true});
    };

    return (
        <Stack sx={{flexGrow: 1, minHeight: 0}} data-testid="persona-page">
            <PageHeader
                backTo={backTo}
                backDisabledReason={form.dirty ? "Save or cancel the changes first" : undefined}
                title={
                    <Typography variant="h3" sx={{flexGrow: 1}}>
                        {persona ? "Edit persona" : "New persona"}
                    </Typography>
                }
            >
                {persona && (
                    <DropdownButton icon={<EllipsisVerticalIcon />} align="end" data-testid="persona-menu">
                        <MenuItem
                            onClick={() => setConfirmingDelete(true)}
                            disabled={isLastPersona}
                            data-testid="delete-persona"
                        >
                            {isLastPersona ? "Delete persona (the last one cannot be deleted)" : "Delete persona"}
                        </MenuItem>
                    </DropdownButton>
                )}
                <Button variant="text" onClick={cancel} disabled={form.submitting}>
                    Cancel
                </Button>
                <Button variant="contained" data-testid="persona-save" {...form.submitButton}>
                    {persona ? "Save" : "Create"}
                </Button>
            </PageHeader>
            {persona && confirmingDelete && (
                <DialogWithClose
                    title={`Delete ${persona.name}`}
                    onClose={() => setConfirmingDelete(false)}
                    testId="delete-persona-dialog"
                >
                    <DialogContent>
                        <Typography gutterBottom>This permanently deletes the persona and its image.</Typography>
                        {conversationCount > 0 && (
                            <Typography gutterBottom>
                                {`The ${conversationCount} ${conversationCount === 1 ? "conversation" : "conversations"} played as ${persona.name} ${conversationCount === 1 ? "keeps" : "keep"} going, with ${persona.name} shown as User.`}
                            </Typography>
                        )}
                        <Typography>There is no undo.</Typography>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setConfirmingDelete(false)}>Cancel</Button>
                        <Button variant="contained" color="error" onClick={remove} data-testid="confirm-delete-persona">
                            Delete
                        </Button>
                    </DialogActions>
                </DialogWithClose>
            )}
            <ScrollArea spacing={2} padding={2} maxWidth="md" data-testid="persona-form">
                <Stack direction="row" spacing={2} sx={{alignItems: "center"}}>
                    <PortraitAvatar imageId={avatarImageId} name={form.values.name} size={64} testId="persona-avatar" />
                    <Button
                        variant="outlined"
                        startIcon={<ImageIcon />}
                        onClick={pickImage}
                        loading={pickingImage}
                        disabled={form.submitting}
                        data-testid="persona-pick-image"
                    >
                        Choose image
                    </Button>
                </Stack>
                <TextField
                    label="Name"
                    helperText="What {{user}} stands for in the character's text and in your messages."
                    fullWidth
                    testId="persona-name"
                    {...form.field("name")}
                />
                <TextField
                    label="Description"
                    helperText="Who you are to the model: looks, background, how you relate to the characters. Copied into each new conversation, where it can be adjusted."
                    multiline
                    minRows={3}
                    fullWidth
                    testId="persona-description"
                    {...form.field("description")}
                />
                {form.submitError && <Alert severity="error">{form.submitError.message}</Alert>}
            </ScrollArea>
        </Stack>
    );
};
