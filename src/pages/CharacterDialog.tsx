import type {Selectable} from "kysely";
import {useState} from "react";
import {useLocation} from "wouter";

import {useDb} from "../db/DatabaseProvider.ts";
import type {Character} from "../db/schema.ts";
import {pickImageFile, storeImageFile} from "../images/pickImage.ts";
import {Button} from "../ui/Button.tsx";
import {Dialog, DialogActions, DialogContent} from "../ui/Dialog.tsx";
import {Stack} from "../ui/Stack.tsx";
import {TextField} from "../ui/TextField.tsx";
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
    const [name, setName] = useState(character?.name ?? "");
    const [prompt, setPrompt] = useState(character?.prompt ?? "");
    const [firstMessage, setFirstMessage] = useState(character?.firstMessage ?? "");
    const [imageId, setImageId] = useState(character?.avatarImageId ?? null);
    const [pickingImage, setPickingImage] = useState(false);

    const originalImageId = character?.avatarImageId ?? null;

    const pickImage = async () => {
        setPickingImage(true);
        try {
            const path = await pickImageFile();
            if (path !== undefined) {
                const previous = imageId;
                setImageId(storeImageFile(db, path));
                // Images picked but replaced within the dialog are never used by anything.
                if (previous !== null && previous !== originalImageId) {
                    db.run(db.query.deleteFrom("image").where("id", "=", previous));
                }
            }
        } finally {
            setPickingImage(false);
        }
    };

    const cancel = () => {
        if (imageId !== null && imageId !== originalImageId) {
            db.run(db.query.deleteFrom("image").where("id", "=", imageId));
        }
        onClose();
    };

    const save = () => {
        const values = {name: name.trim(), prompt, firstMessage, avatarImageId: imageId};
        if (character === undefined) {
            const id = db.run(db.query.insertInto("character").values(values).returning("id")).id;
            onClose();
            navigate(`/characters/${id}`);
            return;
        }
        db.run(db.query.updateTable("character").set(values).where("id", "=", character.id));
        if (originalImageId !== null && originalImageId !== imageId) {
            db.run(db.query.deleteFrom("image").where("id", "=", originalImageId));
        }
        onClose();
    };

    return (
        <Dialog
            title={character === undefined ? "New character" : "Edit character"}
            onClose={cancel}
            disableBackdropClose
            style={{width: 480}}
            testId="character-dialog"
        >
            <DialogContent>
                <Stack spacing={2}>
                    <Stack direction="row" spacing={2} style={{alignItems: "center"}}>
                        <Avatar imageId={imageId} name={name} size={64} testId="character-avatar" />
                        <Button
                            variant="outlined"
                            startIcon={<ImageIcon />}
                            onClick={pickImage}
                            loading={pickingImage}
                            testId="character-pick-image"
                        >
                            Choose image
                        </Button>
                    </Stack>
                    <TextField
                        label="Name"
                        value={name}
                        onChange={setName}
                        autoFocus
                        fullWidth
                        testId="character-name"
                    />
                    <TextField
                        label="Prompt"
                        helperText="Copied into each new conversation, where it can be tweaked before the first message."
                        value={prompt}
                        onChange={setPrompt}
                        multiline
                        maxRows={8}
                        fullWidth
                        testId="character-prompt"
                    />
                    <TextField
                        label="First message"
                        helperText="Opens every new conversation."
                        value={firstMessage}
                        onChange={setFirstMessage}
                        multiline
                        maxRows={6}
                        fullWidth
                        testId="character-first-message"
                    />
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button variant="text" onClick={cancel}>
                    Cancel
                </Button>
                <Button onClick={save} disabled={name.trim() === ""} testId="character-save">
                    {character === undefined ? "Create" : "Save"}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
