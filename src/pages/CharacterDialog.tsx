import type {Selectable} from "kysely";
import {useState} from "react";
import {useLocation} from "wouter";

import {useDb} from "../db/DatabaseProvider.ts";
import type {Character} from "../db/schema.ts";
import {pickImageFile, storeImageFile} from "../images/pickImage.ts";
import {Alert} from "../ui/Alert.tsx";
import {Dialog, DialogActions, DialogContent} from "../ui/Dialog.tsx";
import {Stack} from "../ui/Stack.tsx";
import {Button} from "../ui/button/Button.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {useForm} from "../ui/form/useForm.ts";
import {ImageIcon} from "../ui/icons/Icons.tsx";

import {Avatar} from "./Avatar.tsx";

export type CharacterDialogProps = {
    /** The character to edit. Left out to create a new one, which is navigated to afterwards. */
    character?: Selectable<Character>;
    onClose: () => void;
};

/** Creates or edits a character. Nothing is written until saved, except images, which are stored when picked. */
export const CharacterDialog = ({character, onClose}: CharacterDialogProps) => {
    const db = useDb("character", "image");
    const [, navigate] = useLocation();
    const [pickingImage, setPickingImage] = useState(false);

    const originalImageId = character?.avatarImageId ?? null;

    const form = useForm({
        initialValues: {
            name: character?.name ?? "",
            prompt: character?.prompt ?? "",
            firstMessage: character?.firstMessage ?? "",
            avatarImageId: originalImageId
        },
        validate: {name: value => !value.trim() && "A name is required."},
        onSubmit: ({name, prompt, firstMessage, avatarImageId}) => {
            const values = {name: name.trim(), prompt, firstMessage, avatarImageId};
            if (!character) {
                const id = db.run(db.query.insertInto("character").values(values).returning("id")).id;
                onClose();
                navigate(`/characters/${id}`);
                return;
            }
            db.run(db.query.updateTable("character").set(values).where("id", "=", character.id));
            if (originalImageId !== null && originalImageId !== avatarImageId) {
                db.run(db.query.deleteFrom("image").where("id", "=", originalImageId));
            }
            onClose();
        }
    });
    const {avatarImageId} = form.values;

    const pickImage = async () => {
        setPickingImage(true);
        try {
            const path = await pickImageFile();
            if (path) {
                form.setValues({avatarImageId: storeImageFile(db, path)});
                // Images picked but replaced within the dialog are never used by anything.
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
        onClose();
    };

    return (
        <Dialog
            title={character ? "Edit character" : "New character"}
            onClose={cancel}
            disableBackdropClose
            style={{width: 480}}
            testId="character-dialog"
        >
            <DialogContent>
                <Stack spacing={2}>
                    <Stack direction="row" spacing={2} style={{alignItems: "center"}}>
                        <Avatar imageId={avatarImageId} name={form.values.name} size={64} testId="character-avatar" />
                        <Button
                            variant="outlined"
                            startIcon={<ImageIcon />}
                            onClick={pickImage}
                            loading={pickingImage}
                            disabled={form.submitting}
                            testId="character-pick-image"
                        >
                            Choose image
                        </Button>
                    </Stack>
                    <TextField label="Name" autoFocus fullWidth testId="character-name" {...form.field("name")} />
                    <TextField
                        label="Prompt"
                        helperText="Copied into each new conversation, where it can be tweaked before the first message."
                        multiline
                        maxRows={8}
                        fullWidth
                        testId="character-prompt"
                        {...form.field("prompt")}
                    />
                    <TextField
                        label="First message"
                        helperText="Opens every new conversation."
                        multiline
                        maxRows={6}
                        fullWidth
                        testId="character-first-message"
                        {...form.field("firstMessage")}
                    />
                    {form.submitError && <Alert severity="error">{form.submitError.message}</Alert>}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button variant="text" onClick={cancel} disabled={form.submitting}>
                    Cancel
                </Button>
                <Button testId="character-save" {...form.submitButton}>
                    {character ? "Save" : "Create"}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
