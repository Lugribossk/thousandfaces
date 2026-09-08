import {Alert, Button, Stack, Typography} from "@mui/material";
import {useState} from "react";
import {useLocation, useParams} from "wouter";

import {useDb} from "../../db/DatabaseProvider.ts";
import {imageFileFilters, storeImageFile} from "../../images/storeImageFile.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {ImageIcon} from "../../ui/icons/Icons.tsx";
import {PortraitAvatar} from "../PortraitAvatar.tsx";

/** Creates or edits a persona, laid out like the character page. Nothing is written until saved, except images. */
export const PersonaEditPage = () => {
    // Without an id the page creates a new persona.
    const {personaId} = useParams<{personaId?: string}>();
    const db = useDb("image", "persona");
    const [, navigate] = useLocation();
    const [pickingImage, setPickingImage] = useState(false);

    const persona = personaId
        ? db.findUnique(db.query.selectFrom("persona").selectAll().where("id", "=", personaId))
        : undefined;
    const originalImageId = persona?.avatarImageId ?? null;
    const backTo = "/settings/personas";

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

    const cancel = () => {
        if (avatarImageId !== null && avatarImageId !== originalImageId) {
            db.run(db.query.deleteFrom("image").where("id", "=", avatarImageId));
        }
        navigate(backTo, {replace: true});
    };

    return (
        <Stack sx={{flexGrow: 1, minHeight: 0}} data-testid="persona-page">
            <PageHeader
                title={
                    <Typography variant="h3" sx={{flexGrow: 1}}>
                        {persona ? "Edit persona" : "New persona"}
                    </Typography>
                }
            >
                <Button variant="text" onClick={cancel} disabled={form.submitting}>
                    Cancel
                </Button>
                <Button variant="contained" data-testid="persona-save" {...form.submitButton}>
                    {persona ? "Save" : "Create"}
                </Button>
            </PageHeader>
            <ScrollArea spacing={2} padding={2} data-testid="persona-form">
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
