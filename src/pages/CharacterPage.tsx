import {Alert, Button, IconButton, Stack, Tooltip, Typography} from "@mui/material";
import {useState} from "react";
import {useLocation, useParams} from "wouter";

import {useDb} from "../db/DatabaseProvider.ts";
import {storeImageFile} from "../images/storeImageFile.ts";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {useForm} from "../ui/form/useForm.ts";
import {ImageIcon, PlusIcon, Trash2Icon} from "../ui/icons/Icons.tsx";

import {Avatar} from "./Avatar.tsx";
import {PageHeader} from "./PageHeader.tsx";

/**
 * Creates or edits a character. A page rather than a dialog so the long text fields can grow freely instead of scrolling
 * inside a scrolling dialog. Nothing is written until saved, except images, which are stored when picked.
 */
export const CharacterPage = () => {
    // Without an id the page creates a new character.
    const {characterId} = useParams<{characterId?: string}>();
    const db = useDb("character", "image");
    const [, navigate] = useLocation();
    const [pickingImage, setPickingImage] = useState(false);

    const character = characterId
        ? db.findUnique(db.query.selectFrom("character").selectAll().where("id", "=", characterId))
        : undefined;
    const originalImageId = character?.avatarImageId ?? null;
    const backTo = characterId ? `/characters/${characterId}` : "/";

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
                navigate(`/characters/${id}`, {replace: true});
                return;
            }
            db.run(db.query.updateTable("character").set(values).where("id", "=", character.id));
            if (originalImageId !== null && originalImageId !== avatarImageId) {
                db.run(db.query.deleteFrom("image").where("id", "=", originalImageId));
            }
            navigate(backTo, {replace: true});
        }
    });
    const {avatarImageId, greetings} = form.values;

    const pickImage = async () => {
        setPickingImage(true);
        try {
            const file = await window.files.openFile({
                title: "Choose an image",
                filters: [{name: "Images", extensions: ["png", "jpg", "jpeg"]}]
            });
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

    const setGreeting = (index: number, value: string) =>
        form.setValues({greetings: greetings.map((greeting, i) => (i === index ? value : greeting))});
    const removeGreeting = (index: number) => form.setValues({greetings: greetings.filter((_, i) => i !== index)});
    const addGreeting = () => form.setValues({greetings: [...greetings, ""]});

    return (
        <Stack sx={{flexGrow: 1, minHeight: 0}} data-testid="character-page">
            <PageHeader
                title={
                    <Typography variant="h3" sx={{flexGrow: 1}}>
                        {character ? "Edit character" : "New character"}
                    </Typography>
                }
            >
                <Button variant="text" onClick={cancel} disabled={form.submitting}>
                    Cancel
                </Button>
                <Button variant="contained" data-testid="character-save" {...form.submitButton}>
                    {character ? "Save" : "Create"}
                </Button>
            </PageHeader>
            <ScrollArea spacing={2} padding={2} data-testid="character-form">
                <Stack direction="row" spacing={2} sx={{alignItems: "center"}}>
                    <Avatar imageId={avatarImageId} name={form.values.name} size={64} testId="character-avatar" />
                    <Button
                        variant="outlined"
                        startIcon={<ImageIcon />}
                        onClick={pickImage}
                        loading={pickingImage}
                        disabled={form.submitting}
                        data-testid="character-pick-image"
                    >
                        Choose image
                    </Button>
                </Stack>
                <TextField label="Name" fullWidth testId="character-name" {...form.field("name")} />
                {/* No maxRows anywhere: a field scrolling inside the page would take the wheel from the page. */}
                <TextField
                    label="Prompt"
                    helperText="Describes the character. {{char}} and {{user}} stand for the names."
                    multiline
                    minRows={3}
                    fullWidth
                    testId="character-prompt"
                    {...form.field("prompt")}
                />
                <TextField
                    label="Scenario"
                    helperText="The situation a conversation starts in. Can be changed per conversation."
                    multiline
                    minRows={2}
                    fullWidth
                    testId="character-scenario"
                    {...form.field("scenario")}
                />
                <TextField
                    label="Example dialogue"
                    helperText="Shows the model how the character speaks."
                    multiline
                    minRows={2}
                    fullWidth
                    testId="character-examples"
                    {...form.field("examples")}
                />
                <Typography variant="caption" color="text.secondary">
                    Greetings
                </Typography>
                {greetings.map((greeting, index) => (
                    // Index keys are fine since the list is only edited in place.
                    <Stack key={index} direction="row" spacing={1} sx={{alignItems: "flex-start"}}>
                        <TextField
                            value={greeting}
                            onChange={value => setGreeting(index, value)}
                            multiline
                            minRows={2}
                            disabled={form.submitting}
                            sx={{flexGrow: 1}}
                            testId={`character-greeting-${index}`}
                        />
                        <Tooltip title="Remove greeting">
                            <span>
                                <IconButton
                                    onClick={() => removeGreeting(index)}
                                    disabled={form.submitting}
                                    data-testid={`character-remove-greeting-${index}`}
                                >
                                    <Trash2Icon />
                                </IconButton>
                            </span>
                        </Tooltip>
                    </Stack>
                ))}
                <Typography variant="caption" color="text.secondary">
                    One is picked to open each conversation. Without any, the user speaks first.
                </Typography>
                <Button
                    variant="text"
                    startIcon={<PlusIcon />}
                    onClick={addGreeting}
                    disabled={form.submitting}
                    sx={{alignSelf: "flex-start"}}
                    data-testid="character-add-greeting"
                >
                    Add greeting
                </Button>
                {form.submitError && <Alert severity="error">{form.submitError.message}</Alert>}
            </ScrollArea>
        </Stack>
    );
};
