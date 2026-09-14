import {Alert, Button, IconButton, Stack, Tooltip, Typography} from "@mui/material";
import {useState} from "react";
import {useLocation, useParams} from "wouter";

import {type GreetingFields, plainGreetings, replaceGreetings} from "../../characters/greetings.ts";
import {useDb} from "../../db/useDb.ts";
import {StoredImage} from "../../images/StoredImage.tsx";
import {imageFileFilters, storeImageFile} from "../../images/storeImageFile.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {ImageIcon, ImagePlusIcon, PlusIcon, Trash2Icon} from "../../ui/icons/Icons.tsx";
import {PortraitAvatar} from "../PortraitAvatar.tsx";

/**
 * The character's extra images with their keywords, saved as they are changed since the images are stored when picked
 * anyway. Only for characters that exist, so the rows have something to belong to.
 */
const CharacterImages = ({characterId}: {characterId: string}) => {
    const db = useDb("characterImage", "image");
    const [adding, setAdding] = useState(false);

    const images = db.findAll(
        db.query.selectFrom("characterImage").selectAll().where("characterId", "=", characterId).orderBy("createdAt")
    );

    const addImage = async () => {
        setAdding(true);
        try {
            const file = await window.files.openFile({title: "Add an image", filters: imageFileFilters});
            if (file) {
                const imageId = storeImageFile(db, file.name, file.data);
                // The file name is a usable keyword until the user writes a better one.
                const keyword = file.name.replace(/\.[^.]+$/, "");
                db.run(db.query.insertInto("characterImage").values({characterId, imageId, keyword}));
            }
        } finally {
            setAdding(false);
        }
    };
    const setKeyword = (id: string, keyword: string) =>
        db.run(db.query.updateTable("characterImage").set({keyword}).where("id", "=", id));
    // Deleting the image row takes the character image with it through the cascade.
    const remove = (imageId: string) => db.run(db.query.deleteFrom("image").where("id", "=", imageId));

    return (
        <Stack spacing={1} data-testid="character-images">
            <Typography variant="caption" color="text.secondary">
                Images
            </Typography>
            {images.map(image => (
                <Stack key={image.id} direction="row" spacing={1} sx={{alignItems: "center"}}>
                    <StoredImage imageId={image.imageId} width={64} height={64} />
                    <TextField
                        label="Keyword"
                        helperText="What the model picks the image by, e.g. an expression or a place."
                        value={image.keyword}
                        onChange={keyword => setKeyword(image.id, keyword)}
                        sx={{flexGrow: 1}}
                        testId="character-image-keyword"
                    />
                    <Tooltip title="Remove image">
                        <IconButton onClick={() => remove(image.imageId)} data-testid="character-remove-image">
                            <Trash2Icon />
                        </IconButton>
                    </Tooltip>
                </Stack>
            ))}
            <Typography variant="caption" color="text.secondary">
                The model can show one of these with a reply when it fits, picked by keyword.
            </Typography>
            <Button
                variant="text"
                startIcon={<ImagePlusIcon />}
                onClick={() => void addImage()}
                loading={adding}
                sx={{alignSelf: "flex-start"}}
                data-testid="character-add-image"
            >
                Add image
            </Button>
        </Stack>
    );
};

/**
 * Creates or edits a character. A page rather than a dialog so the long text fields can grow freely instead of scrolling
 * inside a scrolling dialog. Nothing is written until saved, except images, which are stored when picked.
 */
export const CharacterEditPage = () => {
    // Without an id the page creates a new character.
    const {characterId} = useParams<{characterId?: string}>();
    const db = useDb("character", "greeting", "image");
    const [, navigate] = useLocation();
    const [pickingImage, setPickingImage] = useState(false);

    const character = characterId
        ? db.findUnique(db.query.selectFrom("character").selectAll().where("id", "=", characterId))
        : undefined;
    const originalGreetings: GreetingFields[] = characterId
        ? db.findAll(
              db.query
                  .selectFrom("greeting")
                  .select(["content", "imageId", "imageAlt", "imageUrl"])
                  .where("characterId", "=", characterId)
                  .orderBy("position")
          )
        : [];
    const originalImageId = character?.avatarImageId ?? null;
    const backTo = characterId ? `/characters/${characterId}` : "/";

    const form = useForm({
        initialValues: {
            name: character?.name ?? "",
            subtitle: character?.subtitle ?? "",
            prompt: character?.prompt ?? "",
            scenario: character?.scenario ?? "",
            examples: character?.examples ?? "",
            greetings: originalGreetings.length > 0 ? originalGreetings : plainGreetings([""]),
            avatarImageId: originalImageId
        },
        validate: {name: value => !value.trim() && "A name is required."},
        onSubmit: ({name, subtitle, prompt, scenario, examples, greetings, avatarImageId}) => {
            const values = {name: name.trim(), subtitle: subtitle.trim(), prompt, scenario, examples, avatarImageId};
            const kept = greetings
                .map(greeting => ({...greeting, content: greeting.content.trim()}))
                .filter(greeting => greeting.content !== "");
            using tx = db.transaction();
            if (!character) {
                const id = db.run(db.query.insertInto("character").values(values).returning("id")).id;
                replaceGreetings(db, id, kept);
                tx.commit();
                navigate(`/characters/${id}`, {replace: true});
                return;
            }
            db.run(db.query.updateTable("character").set(values).where("id", "=", character.id));
            replaceGreetings(db, character.id, kept);
            // The images of removed greetings, which the foreign key only unlinks.
            const orphaned = originalGreetings
                .map(greeting => greeting.imageId)
                .filter((id): id is string => id !== null && !kept.some(greeting => greeting.imageId === id));
            if (originalImageId !== null && originalImageId !== avatarImageId) {
                orphaned.push(originalImageId);
            }
            if (orphaned.length > 0) {
                db.run(db.query.deleteFrom("image").where("id", "in", orphaned));
            }
            tx.commit();
            navigate(backTo, {replace: true});
        }
    });
    const {avatarImageId, greetings} = form.values;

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

    const setGreeting = (index: number, content: string) =>
        form.setValues({greetings: greetings.map((greeting, i) => (i === index ? {...greeting, content} : greeting))});
    const removeGreeting = (index: number) => form.setValues({greetings: greetings.filter((_, i) => i !== index)});
    const addGreeting = () => form.setValues({greetings: [...greetings, ...plainGreetings([""])]});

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
            <ScrollArea spacing={2} padding={2} maxWidth="md" data-testid="character-form">
                <Stack direction="row" spacing={2} sx={{alignItems: "center"}}>
                    <PortraitAvatar
                        imageId={avatarImageId}
                        name={form.values.name}
                        size={64}
                        testId="character-avatar"
                    />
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
                <TextField
                    label="Subtitle"
                    helperText="A tagline or scenario name shown under the name. Only for you, the model never sees it."
                    fullWidth
                    testId="character-subtitle"
                    {...form.field("subtitle")}
                />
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
                        {greeting.imageId !== null && (
                            <Tooltip title={greeting.imageAlt}>
                                <StoredImage imageId={greeting.imageId} width={64} height={64} />
                            </Tooltip>
                        )}
                        <TextField
                            value={greeting.content}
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
                    One is picked to open each conversation. Without any, the user speaks first. A picture that came
                    with an imported greeting is shown along with it.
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
                {character && <CharacterImages characterId={character.id} />}
                {form.submitError && <Alert severity="error">{form.submitError.message}</Alert>}
            </ScrollArea>
        </Stack>
    );
};
