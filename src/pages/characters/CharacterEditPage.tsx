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
import {sum} from "es-toolkit";
import React, {useRef, useState} from "react";
import {useTranslation} from "react-i18next";
import {useLocation, useParams} from "wouter";

import {type GreetingFields, plainGreetings, replaceGreetings} from "../../characters/greetings.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {StoredImage} from "../../images/StoredImage.tsx";
import {imageFileFilters, storeImageFile} from "../../images/storeImageFile.ts";
import {estimateTextTokens, formatTokens} from "../../llm/textTokens.ts";
import {FileDropArea} from "../../ui/FileDropArea.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {SidebarLayout} from "../../ui/SidebarLayout.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {ImageIcon, ImagePlusIcon, PlusIcon, Trash2Icon} from "../../ui/icons/Icons.tsx";
import {sectionAttribute, useActiveSection} from "../../ui/useActiveSection.ts";
import {CharacterPortrait} from "../CharacterPortrait.tsx";

/**
 * The parts of the form in page order, listed in the sidebar to jump between and named by the matching field label.
 * Images only exist for saved characters.
 */
const sectionIds = ["name", "prompt", "scenario", "examples", "greetings", "images", "creatorNotes"] as const;
const sectionIdsWithoutImages = sectionIds.filter(id => id !== "images");
type SectionId = (typeof sectionIds)[number];

/** One part of the form, found by the sidebar. The scroll margin keeps the page padding when jumped to. */
const Section: React.FunctionComponent<StackProps & {id: SectionId}> = ({id, ...props}) => (
    <Stack spacing={2} {...{[sectionAttribute]: id}} sx={{scrollMarginTop: 16}} {...props} />
);

/**
 * One image's keyword, saved trimmed on every change. The field keeps its own text so that a space being typed is not
 * trimmed away before the next word comes.
 */
const KeywordField: React.FunctionComponent<{id: string; keyword: string}> = ({id, keyword}) => {
    const db = useDb();
    const [text, setText] = useState(keyword);
    const {t} = useTranslation();
    const change = (value: string) => {
        setText(value);
        db.run(db.query.updateTable("characterImage").set({keyword: value.trim()}).where("id", "=", id));
    };
    return (
        <TextField
            label={t("character.images.keyword")}
            helperText={t("character.images.keywordHelp")}
            value={text}
            onChange={change}
            sx={{flexGrow: 1}}
            testId="character-image-keyword"
        />
    );
};

/**
 * The character's extra images with their keywords, saved as they are changed since the images are stored when picked
 * anyway. Only for characters that exist, so the rows have something to belong to.
 */
const CharacterImages: React.FunctionComponent<{characterId: string}> = ({characterId}) => {
    const db = useDb("characterImage", "image");
    const [adding, setAdding] = useState(false);
    const {t} = useTranslation();

    const images = db.findAll(
        db.query.selectFrom("characterImage").selectAll().where("characterId", "=", characterId).orderBy("createdAt")
    );

    const addImage = async () => {
        setAdding(true);
        try {
            const file = await window.files.openFile({
                title: t("character.images.addDialogTitle"),
                filters: imageFileFilters
            });
            if (file) {
                const imageId = storeImageFile(db, file.name, file.data);
                // The file name is a usable keyword until the user writes a better one.
                const keyword = file.name.replace(/\.[^.]+$/, "").trim();
                db.run(db.query.insertInto("characterImage").values({characterId, imageId, keyword}));
            }
        } finally {
            setAdding(false);
        }
    };
    // Deleting the image row takes the character image with it through the cascade.
    const remove = (imageId: string) => db.run(db.query.deleteFrom("image").where("id", "=", imageId));

    return (
        <Section id="images" spacing={1} data-testid="character-images">
            <Typography variant="caption" color="text.secondary">
                {t("character.fields.images")}
            </Typography>
            {images.map(image => (
                <Stack key={image.id} direction="row" spacing={1} sx={{alignItems: "center"}}>
                    <StoredImage imageId={image.imageId} width={64} height={64} />
                    <KeywordField id={image.id} keyword={image.keyword} />
                    <Tooltip title={t("character.images.remove")}>
                        <IconButton onClick={() => remove(image.imageId)} data-testid="character-remove-image">
                            <Trash2Icon />
                        </IconButton>
                    </Tooltip>
                </Stack>
            ))}
            <Typography variant="caption" color="text.secondary">
                {t("character.images.help")}
            </Typography>
            <Button
                variant="text"
                startIcon={<ImagePlusIcon />}
                onClick={() => void addImage()}
                loading={adding}
                sx={{alignSelf: "flex-start"}}
                data-testid="character-add-image"
            >
                {t("character.images.add")}
            </Button>
        </Section>
    );
};

/**
 * Creates or edits a character. A page rather than a dialog so the long text fields can grow freely instead of scrolling
 * inside a scrolling dialog. Nothing is written until saved, except images, which are stored when picked.
 */
export const CharacterEditPage: React.FunctionComponent = () => {
    // Without an id the page creates a new character.
    const {characterId} = useParams<{characterId?: string}>();
    const db = useDb("character", "greeting", "image");
    const [, navigate] = useLocation();
    const [pickingImage, setPickingImage] = useState(false);
    const [imageError, setImageError] = useState<string | undefined>(undefined);
    const formRef = useRef<HTMLDivElement>(null);
    const {active, jumpTo} = useActiveSection(formRef, characterId ? sectionIds : sectionIdsWithoutImages);
    const {t} = useTranslation();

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
            creatorNotes: character?.creatorNotes ?? "",
            greetings: originalGreetings.length > 0 ? originalGreetings : plainGreetings([""]),
            avatarImageId: originalImageId
        },
        validate: {name: value => !value.trim() && t("common.nameRequired")},
        onSubmit: ({name, subtitle, prompt, scenario, examples, creatorNotes, greetings, avatarImageId}) => {
            const values = {
                name: name.trim(),
                subtitle: subtitle.trim(),
                prompt,
                scenario,
                examples,
                creatorNotes,
                avatarImageId
            };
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

    const sectionTokens: Partial<Record<SectionId, number>> = {
        prompt: estimateTextTokens(form.values.prompt),
        scenario: estimateTextTokens(form.values.scenario),
        examples: estimateTextTokens(form.values.examples),
        greetings: Math.max(0, ...greetings.map(greeting => estimateTextTokens(greeting.content)))
    };
    const totalTokens = sum(Object.values(sectionTokens));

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
            discardPickedImage();
            form.setValues({avatarImageId: imageId});
        } catch (error) {
            setImageError(errorMessage(error));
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
        } finally {
            setPickingImage(false);
        }
    };

    const cancel = () => {
        discardPickedImage();
        navigate(backTo, {replace: true});
    };

    const setGreeting = (index: number, content: string) =>
        form.setValues({greetings: greetings.map((greeting, i) => (i === index ? {...greeting, content} : greeting))});
    const removeGreeting = (index: number) => form.setValues({greetings: greetings.filter((_, i) => i !== index)});
    const addGreeting = () => form.setValues({greetings: [...greetings, ...plainGreetings([""])]});

    return (
        <SidebarLayout
            title={character ? character.name : ""}
            backTo={backTo}
            backDisabledReason={form.dirty ? t("common.saveOrCancelFirst") : undefined}
            sidebarTestId="character-edit-sidebar"
            sidebar={
                <ScrollArea padding={1} spacing={1}>
                    <List disablePadding sx={{display: "flex", flexDirection: "column", gap: 0.5}}>
                        {(character ? sectionIds : sectionIdsWithoutImages).map(id => {
                            const tokens = sectionTokens[id];
                            return (
                                <ListItemButton
                                    key={id}
                                    onClick={() => jumpTo(id)}
                                    selected={id === active}
                                    sx={{borderRadius: 1}}
                                    data-testid={`section-${id}`}
                                >
                                    <ListItemText
                                        primary={t(`character.fields.${id}`)}
                                        slotProps={{primary: {noWrap: true}}}
                                    />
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
                        {t("character.tokens", {tokens: formatTokens(totalTokens)})}
                        {greetings.length > 1 && ` ${t("character.tokensLongestGreeting")}`}
                    </Typography>
                </ScrollArea>
            }
        >
            <FileDropArea
                hint={t("character.dropHint")}
                onFiles={files => {
                    const [file] = files;
                    if (file) {
                        takeImage(file.name, file.data);
                    }
                }}
                disabled={form.submitting}
            >
                <PageHeader title={character ? t("character.editTitle") : t("character.newTitle")} variant="h3">
                    <Button variant="text" onClick={cancel} disabled={form.submitting}>
                        {t("common.cancel")}
                    </Button>
                    <Button variant="contained" data-testid="character-save" {...form.submitButton}>
                        {character ? t("common.save") : t("common.create")}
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
                                {t("common.chooseImage")}
                            </Button>
                        </Stack>
                        {imageError && (
                            <Alert severity="error" onClose={() => setImageError(undefined)} data-testid="image-error">
                                {imageError}
                            </Alert>
                        )}
                        <TextField
                            label={t("character.fields.name")}
                            fullWidth
                            testId="character-name"
                            {...form.field("name")}
                        />
                        <TextField
                            label={t("character.fields.subtitle")}
                            helperText={t("character.fields.subtitleHelp")}
                            fullWidth
                            testId="character-subtitle"
                            {...form.field("subtitle")}
                        />
                    </Section>
                    {/* No maxRows anywhere: a field scrolling inside the page would take the wheel from the page. */}
                    <Section id="prompt">
                        <TextField
                            label={t("character.fields.prompt")}
                            helperText={t("character.fields.promptHelp")}
                            multiline
                            minRows={3}
                            fullWidth
                            testId="character-prompt"
                            {...form.field("prompt")}
                        />
                    </Section>
                    <Section id="scenario">
                        <TextField
                            label={t("character.fields.scenario")}
                            helperText={t("character.fields.scenarioHelp")}
                            multiline
                            minRows={2}
                            fullWidth
                            testId="character-scenario"
                            {...form.field("scenario")}
                        />
                    </Section>
                    <Section id="examples">
                        <TextField
                            label={t("character.fields.examples")}
                            helperText={t("character.fields.examplesHelp")}
                            multiline
                            minRows={2}
                            fullWidth
                            testId="character-examples"
                            {...form.field("examples")}
                        />
                    </Section>
                    <Section id="greetings">
                        <Typography variant="caption" color="text.secondary">
                            {t("character.fields.greetings")}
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
                                <Tooltip title={t("character.removeGreeting")}>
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
                            {t("character.fields.greetingsHelp")}
                        </Typography>
                        <Button
                            variant="text"
                            startIcon={<PlusIcon />}
                            onClick={addGreeting}
                            disabled={form.submitting}
                            sx={{alignSelf: "flex-start"}}
                            data-testid="character-add-greeting"
                        >
                            {t("character.addGreeting")}
                        </Button>
                    </Section>
                    {character && <CharacterImages characterId={character.id} />}
                    <Section id="creatorNotes">
                        <TextField
                            label={t("character.fields.creatorNotes")}
                            helperText={t("character.fields.creatorNotesHelp")}
                            multiline
                            minRows={2}
                            fullWidth
                            testId="character-creator-notes"
                            {...form.field("creatorNotes")}
                        />
                    </Section>
                    {form.submitError && <Alert severity="error">{form.submitError.message}</Alert>}
                </ScrollArea>
            </FileDropArea>
        </SidebarLayout>
    );
};
