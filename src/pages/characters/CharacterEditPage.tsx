import {
    Alert,
    Button,
    Divider,
    IconButton,
    List,
    ListItemButton,
    ListItemText,
    Stack,
    type StackProps,
    Tooltip,
    Typography
} from "@mui/material";
import {useRef, useState} from "react";
import {useLocation, useParams} from "wouter";

import {type GreetingFields, plainGreetings, replaceGreetings} from "../../characters/greetings.ts";
import {useDb} from "../../db/useDb.ts";
import {StoredImage} from "../../images/StoredImage.tsx";
import {imageFileFilters, storeImageFile} from "../../images/storeImageFile.ts";
import {estimateTextTokens, formatTokens} from "../../llm/textTokens.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {SidebarLayout} from "../../ui/SidebarLayout.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {ImageIcon, ImagePlusIcon, PlusIcon, Trash2Icon} from "../../ui/icons/Icons.tsx";
import {sectionAttribute, useActiveSection} from "../../ui/useActiveSection.ts";
import {CharacterPortrait} from "../CharacterPortrait.tsx";

/** The parts of the form in page order, listed in the sidebar to jump between. Images only exist for saved characters. */
const sections = [
    {id: "name", name: "Name"},
    {id: "prompt", name: "Prompt"},
    {id: "scenario", name: "Scenario"},
    {id: "examples", name: "Example dialogue"},
    {id: "greetings", name: "Greetings"},
    {id: "images", name: "Additional images"}
] as const;
const sectionIds = sections.map(section => section.id);
const sectionIdsWithoutImages = sectionIds.filter(id => id !== "images");

/** One part of the form, found by the sidebar. The scroll margin keeps the page padding when jumped to. */
const Section = ({id, ...props}: StackProps & {id: (typeof sections)[number]["id"]}) => (
    <Stack spacing={2} {...{[sectionAttribute]: id}} sx={{scrollMarginTop: 16}} {...props} />
);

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
        <Section id="images" spacing={1} data-testid="character-images">
            <Typography variant="caption" color="text.secondary">
                Additional images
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
        </Section>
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
    const formRef = useRef<HTMLDivElement>(null);
    const {active, jumpTo} = useActiveSection(formRef, characterId ? sectionIds : sectionIdsWithoutImages);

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

    const sectionTokens: Partial<Record<(typeof sections)[number]["id"], number>> = {
        prompt: estimateTextTokens(form.values.prompt),
        scenario: estimateTextTokens(form.values.scenario),
        examples: estimateTextTokens(form.values.examples),
        greetings: Math.max(0, ...greetings.map(greeting => estimateTextTokens(greeting.content)))
    };
    const totalTokens = Object.values(sectionTokens).reduce((sum, tokens) => sum + tokens, 0);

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
        <SidebarLayout
            title={character ? character.name : "New character"}
            backTo={backTo}
            backDisabledReason={form.dirty ? "Save or cancel the changes first" : undefined}
            sidebarTestId="character-edit-sidebar"
            sidebar={
                <ScrollArea padding={1} spacing={1}>
                    <List disablePadding sx={{display: "flex", flexDirection: "column", gap: 0.5}}>
                        {sections
                            .filter(section => character !== undefined || section.id !== "images")
                            .map(section => {
                                const tokens = sectionTokens[section.id];
                                return (
                                    <ListItemButton
                                        key={section.id}
                                        onClick={() => jumpTo(section.id)}
                                        selected={section.id === active}
                                        sx={{borderRadius: 1}}
                                        data-testid={`section-${section.id}`}
                                    >
                                        <ListItemText primary={section.name} slotProps={{primary: {noWrap: true}}} />
                                        {tokens !== undefined && tokens > 0 && (
                                            <Typography
                                                variant="caption"
                                                color="text.secondary"
                                                sx={{fontVariantNumeric: "tabular-nums"}}
                                            >
                                                {`~${formatTokens(tokens)}`}
                                            </Typography>
                                        )}
                                    </ListItemButton>
                                );
                            })}
                    </List>
                    <Divider />
                    <Typography variant="caption" color="text.secondary" sx={{px: 1}} data-testid="character-tokens">
                        {`About ${formatTokens(totalTokens)} tokens.`}
                        {greetings.length > 1 && " Counting only the longest greeting."}
                    </Typography>
                </ScrollArea>
            }
        >
            <PageHeader title={character ? "Edit character" : "New character"} variant="h3">
                <Button variant="text" onClick={cancel} disabled={form.submitting}>
                    Cancel
                </Button>
                <Button variant="contained" data-testid="character-save" {...form.submitButton}>
                    {character ? "Save" : "Create"}
                </Button>
            </PageHeader>
            <ScrollArea ref={formRef} spacing={2} padding={2} maxWidth="md" data-testid="character-form">
                <Section id="name">
                    <Stack direction="row" spacing={2} sx={{alignItems: "flex-end"}}>
                        <CharacterPortrait
                            imageId={avatarImageId}
                            name={form.values.name}
                            width={120}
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
                </Section>
                {/* No maxRows anywhere: a field scrolling inside the page would take the wheel from the page. */}
                <Section id="prompt">
                    <TextField
                        label="Prompt"
                        helperText="Describes the character. {{char}} and {{user}} stand for the names."
                        multiline
                        minRows={3}
                        fullWidth
                        testId="character-prompt"
                        {...form.field("prompt")}
                    />
                </Section>
                <Section id="scenario">
                    <TextField
                        label="Scenario"
                        helperText="The situation a conversation starts in. Can be changed per conversation."
                        multiline
                        minRows={2}
                        fullWidth
                        testId="character-scenario"
                        {...form.field("scenario")}
                    />
                </Section>
                <Section id="examples">
                    <TextField
                        label="Example dialogue"
                        helperText="Shows the model how the character speaks."
                        multiline
                        minRows={2}
                        fullWidth
                        testId="character-examples"
                        {...form.field("examples")}
                    />
                </Section>
                <Section id="greetings">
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
                </Section>
                {character && <CharacterImages characterId={character.id} />}
                {form.submitError && <Alert severity="error">{form.submitError.message}</Alert>}
            </ScrollArea>
        </SidebarLayout>
    );
};
