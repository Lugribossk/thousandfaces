import {Alert, Button, DialogActions, DialogContent, MenuItem, Stack, Typography} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";
import {useLocation, useParams} from "wouter";

import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {imageFileFilters, storeImageFile, UnsupportedImageError} from "../../images/storeImageFile.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {FileDropArea} from "../../ui/FileDropArea.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {EllipsisVerticalIcon, ImageIcon} from "../../ui/icons/Icons.tsx";
import {CharacterPortrait} from "../CharacterPortrait.tsx";

/** Creates or edits a persona, laid out like the character page. Nothing is written until saved, except images. */
export const PersonaEditPage: React.FunctionComponent = () => {
    // Without an id the page creates a new persona.
    const {personaId} = useParams<{personaId?: string}>();
    const db = useDb("conversation", "image", "persona");
    const [, navigate] = useLocation();
    const [pickingImage, setPickingImage] = useState(false);
    const [imageError, setImageError] = useState<string | undefined>(undefined);
    const {t} = useTranslation();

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
        validate: {name: value => !value.trim() && t("common.nameRequired")},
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

    /** Drops an image picked on this visit, which nothing refers to until saved. */
    const discardPickedImage = () => {
        if (avatarImageId !== null && avatarImageId !== originalImageId) {
            db.run(db.query.deleteFrom("image").where("id", "=", avatarImageId));
        }
    };

    const takeImage = (name: string, data: Uint8Array) => {
        setImageError(undefined);
        try {
            const imageId = storeImageFile(db, name, data);
            // Images picked but replaced before saving are never used by anything.
            discardPickedImage();
            form.setValues({avatarImageId: imageId});
        } catch (error) {
            setImageError(error instanceof UnsupportedImageError ? t("common.unsupportedImage") : errorMessage(error));
        }
    };

    const pickImage = async () => {
        setPickingImage(true);
        try {
            const file = await window.files.openFile({
                title: t("common.chooseImageDialogTitle"),
                filters: imageFileFilters
            });
            if (file) {
                takeImage(file.name, file.data);
            }
        } catch (error) {
            setImageError(errorMessage(error));
        } finally {
            setPickingImage(false);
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
        <FileDropArea
            hint={t("persona.dropHint")}
            onFiles={files => {
                const [file] = files;
                if (file) {
                    takeImage(file.name, file.data);
                }
            }}
            disabled={form.submitting}
            data-testid="persona-page"
        >
            <PageHeader
                backTo={backTo}
                backDisabledReason={form.dirty ? t("common.saveOrCancelFirst") : undefined}
                title={
                    <Typography variant="h3" sx={{flexGrow: 1}}>
                        {persona ? t("persona.editTitle") : t("persona.newTitle")}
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
                            {isLastPersona ? t("persona.deleteLast") : t("persona.deletePersona")}
                        </MenuItem>
                    </DropdownButton>
                )}
                <Button variant="text" onClick={cancel} disabled={form.submitting}>
                    {t("common.cancel")}
                </Button>
                <Button variant="contained" data-testid="persona-save" {...form.submitButton}>
                    {persona ? t("common.save") : t("common.create")}
                </Button>
            </PageHeader>
            {persona && confirmingDelete && (
                <DialogWithClose
                    title={t("persona.delete.title", {name: persona.name})}
                    onClose={() => setConfirmingDelete(false)}
                    testId="delete-persona-dialog"
                >
                    <DialogContent>
                        <Typography gutterBottom>{t("persona.delete.body")}</Typography>
                        {conversationCount > 0 && (
                            <Typography gutterBottom>
                                {t("persona.delete.conversations", {
                                    count: conversationCount,
                                    name: persona.name,
                                    fallback: t("persona.fallbackName")
                                })}
                            </Typography>
                        )}
                        <Typography>{t("common.noUndo")}</Typography>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setConfirmingDelete(false)}>{t("common.cancel")}</Button>
                        <Button variant="contained" color="error" onClick={remove} data-testid="confirm-delete-persona">
                            {t("common.delete")}
                        </Button>
                    </DialogActions>
                </DialogWithClose>
            )}
            <ScrollArea spacing={2} padding={2} maxWidth="md" data-testid="persona-form">
                <Stack direction="row" spacing={2} sx={{alignItems: "flex-end"}}>
                    <CharacterPortrait
                        imageId={avatarImageId}
                        name={form.values.name}
                        width={120}
                        testId="persona-avatar"
                    />
                    <Button
                        variant="outlined"
                        startIcon={<ImageIcon />}
                        onClick={pickImage}
                        loading={pickingImage}
                        disabled={form.submitting}
                        data-testid="persona-pick-image"
                    >
                        {t("common.chooseImage")}
                    </Button>
                </Stack>
                {imageError && (
                    <Alert severity="error" onClose={() => setImageError(undefined)} data-testid="image-error">
                        {imageError}
                    </Alert>
                )}
                <TextField
                    label={t("common.name")}
                    helperText={t("persona.nameHelp")}
                    fullWidth
                    testId="persona-name"
                    {...form.field("name")}
                />
                <TextField
                    label={t("persona.description")}
                    helperText={t("persona.descriptionHelp")}
                    multiline
                    minRows={3}
                    fullWidth
                    testId="persona-description"
                    {...form.field("description")}
                />
                {form.submitError && <Alert severity="error">{form.submitError.message}</Alert>}
            </ScrollArea>
        </FileDropArea>
    );
};
