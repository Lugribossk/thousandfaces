import type {Selectable} from "kysely";
import {useState} from "react";
import {useLocation} from "wouter";

import {useDb} from "../db/DatabaseProvider.ts";
import type {Character} from "../db/schema.ts";
import {pickImageFile, storeImageFile} from "../images/pickImage.ts";
import {Alert} from "../ui/Alert.tsx";
import {Dialog, DialogActions, DialogContent} from "../ui/Dialog.tsx";
import {Stack} from "../ui/Stack.tsx";
import {Tooltip} from "../ui/Tooltip.tsx";
import {Typography} from "../ui/Typography.tsx";
import {Button} from "../ui/button/Button.tsx";
import {IconButton} from "../ui/button/IconButton.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {useForm} from "../ui/form/useForm.ts";
import {ImageIcon, PlusIcon, Trash2Icon} from "../ui/icons/Icons.tsx";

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
            scenario: character?.scenario ?? "",
            examples: character?.examples ?? "",
            greetings: character?.greetings ?? [""],
            avatarImageId: originalImageId
        },
        validate: {name: value => !value.trim() && "A name is required."},
        onSubmit: ({name, prompt, scenario, examples, greetings, avatarImageId}) => {
            const values = {
                name: name.trim(),
                prompt,
                scenario,
                examples,
                greetings: JSON.stringify(
                    greetings.map(greeting => greeting.trim()).filter(greeting => greeting !== "")
                ),
                avatarImageId
            };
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
    const {avatarImageId, greetings} = form.values;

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

    const setGreeting = (index: number, value: string) =>
        form.setValues({greetings: greetings.map((greeting, i) => (i === index ? value : greeting))});
    const removeGreeting = (index: number) => form.setValues({greetings: greetings.filter((_, i) => i !== index)});

    return (
        <Dialog
            title={character ? "Edit character" : "New character"}
            onClose={cancel}
            disableBackdropClose
            style={{width: 560}}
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
                        helperText="Describes the character. {{char}} and {{user}} stand for the names."
                        multiline
                        maxRows={8}
                        fullWidth
                        testId="character-prompt"
                        {...form.field("prompt")}
                    />
                    <TextField
                        label="Scenario"
                        helperText="The situation a conversation starts in. Can be changed per conversation."
                        multiline
                        minRows={2}
                        maxRows={6}
                        fullWidth
                        testId="character-scenario"
                        {...form.field("scenario")}
                    />
                    <TextField
                        label="Example dialogue"
                        helperText="Shows the model how the character speaks."
                        multiline
                        minRows={2}
                        maxRows={8}
                        fullWidth
                        testId="character-examples"
                        {...form.field("examples")}
                    />
                    <Stack spacing={1}>
                        <Typography variant="caption">Greetings</Typography>
                        {greetings.map((greeting, index) => (
                            // Index keys are fine since the list is only edited in place.
                            <Stack key={index} direction="row" spacing={1} style={{alignItems: "flex-start"}}>
                                <TextField
                                    value={greeting}
                                    onChange={value => setGreeting(index, value)}
                                    multiline
                                    minRows={2}
                                    maxRows={6}
                                    disabled={form.submitting}
                                    style={{flexGrow: 1}}
                                    testId={`character-greeting-${index}`}
                                />
                                <Tooltip title="Remove greeting">
                                    <IconButton
                                        onClick={() => removeGreeting(index)}
                                        disabled={form.submitting}
                                        testId={`character-remove-greeting-${index}`}
                                    >
                                        <Trash2Icon />
                                    </IconButton>
                                </Tooltip>
                            </Stack>
                        ))}
                        <Typography variant="caption" color="text.secondary">
                            One is picked to open each conversation. Without any, the user speaks first.
                        </Typography>
                        <Button
                            variant="text"
                            startIcon={<PlusIcon />}
                            onClick={() => form.setValues({greetings: [...greetings, ""]})}
                            disabled={form.submitting}
                            style={{alignSelf: "flex-start"}}
                            testId="character-add-greeting"
                        >
                            Add greeting
                        </Button>
                    </Stack>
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
