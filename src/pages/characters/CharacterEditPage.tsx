import {
    Alert,
    Button,
    Card,
    CardContent,
    Divider,
    IconButton,
    Stack,
    type StackProps,
    Tooltip,
    Typography
} from "@mui/material";
import {sum} from "es-toolkit";
import React, {type ReactNode, useRef, useState} from "react";
import {useTranslation} from "react-i18next";
import {useLocation, useParams} from "wouter";

import {type GreetingFields, plainGreetings, replaceGreetings} from "../../characters/greetings.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import type {PickedFile} from "../../electron/api.ts";
import {StoredImage} from "../../images/StoredImage.tsx";
import {imageFileFilters, storeImageFile, UnsupportedImageError} from "../../images/storeImageFile.ts";
import {estimateTextTokens, formatTokens} from "../../llm/textTokens.ts";
import {CardHeader} from "../../ui/CardHeader.tsx";
import {FileDropArea} from "../../ui/FileDropArea.tsx";
import {NavItem, NavList} from "../../ui/NavList.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {SidebarLayout} from "../../ui/SidebarLayout.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {ImageIcon, ImagePlusIcon, PlusIcon, Trash2Icon} from "../../ui/icons/Icons.tsx";
import {sectionAttribute, useActiveSection} from "../../ui/useActiveSection.ts";
import {CharacterPortrait} from "../CharacterPortrait.tsx";

import {useVoiceSample, VoiceSection} from "./VoiceSection.tsx";

/**
 * The parts of the form in page order, listed in the sidebar to jump between and named by the matching field label.
 * Images only exist for saved characters.
 */
const sectionIds = ["name", "prompt", "scenario", "examples", "greetings", "images", "voice", "creatorNotes"] as const;
const sectionIdsWithoutImages = sectionIds.filter(id => id !== "images");
type SectionId = (typeof sectionIds)[number];

/** What a card does with a file dropped on it, for the sections that take one. */
type Drop = {hint: string; onFile: (file: PickedFile) => void; disabled?: boolean};

/**
 * One part of the form as a card with the section's name as its title, found by the sidebar. The scroll margin keeps the
 * page padding when jumped to. With a drop, the whole card takes a file dragged onto it. The drop area is always there,
 * only disabled, so switching it on does not remount the card's content.
 */
const Section: React.FunctionComponent<{
    id: SectionId;
    spacing?: StackProps["spacing"];
    drop?: Drop;
    testId?: string;
    children: ReactNode;
}> = ({id, spacing = 2, drop, testId, children}) => {
    const {t} = useTranslation();
    return (
        <Card {...{[sectionAttribute]: id}} sx={{scrollMarginTop: 16, flexShrink: 0}} data-testid={testId}>
            <FileDropArea
                hint={drop?.hint ?? ""}
                onFiles={([file]) => {
                    if (file) {
                        drop?.onFile(file);
                    }
                }}
                disabled={!drop || drop.disabled}
                data-testid={`${id}-drop-area`}
            >
                <CardHeader title={t(`character.fields.${id}`)} />
                <CardContent component={Stack} spacing={spacing}>
                    {children}
                </CardContent>
            </FileDropArea>
        </Card>
    );
};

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
    const [error, setError] = useState<string>();
    const {t} = useTranslation();

    const images = db.findAll(
        db.query.selectFrom("characterImage").selectAll().where("characterId", "=", characterId).orderBy("createdAt")
    );

    const addImageFile = (file: PickedFile) => {
        setError(undefined);
        try {
            using tx = db.transaction();
            const imageId = storeImageFile(db, file.name, file.data);
            // The file name is a usable keyword until the user writes a better one.
            const keyword = file.name.replace(/\.[^.]+$/, "").trim();
            db.run(db.query.insertInto("characterImage").values({characterId, imageId, keyword}));
            tx.commit();
        } catch (failure) {
            setError(failure instanceof UnsupportedImageError ? t("common.unsupportedImage") : errorMessage(failure));
        }
    };
    const addImage = async () => {
        setAdding(true);
        try {
            const file = await window.files.openFile({
                title: t("character.images.addDialogTitle"),
                filters: imageFileFilters
            });
            if (file) {
                addImageFile(file);
            }
        } catch (failure) {
            setError(errorMessage(failure));
        } finally {
            setAdding(false);
        }
    };
    // Deleting the image row takes the character image with it through the cascade.
    const remove = (imageId: string) => db.run(db.query.deleteFrom("image").where("id", "=", imageId));

    return (
        <Section
            id="images"
            spacing={1}
            drop={{hint: t("character.images.dropHint"), onFile: addImageFile}}
            testId="character-images"
        >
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
            <Typography variant="caption">{t("character.images.help")}</Typography>
            {error && (
                <Alert severity="error" onClose={() => setError(undefined)} data-testid="character-images-error">
                    {error}
                </Alert>
            )}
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
    const voiceSample = useVoiceSample(characterId);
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
            avatarImageId: originalImageId,
            voiceMode: character?.voiceMode ?? "none",
            voiceInstructions: character?.voiceInstructions ?? ""
        },
        validate: {name: value => !value.trim() && t("common.nameRequired")},
        onSubmit: ({
            name,
            subtitle,
            prompt,
            scenario,
            examples,
            creatorNotes,
            greetings,
            avatarImageId,
            voiceMode,
            voiceInstructions
        }) => {
            const values = {
                name: name.trim(),
                subtitle: subtitle.trim(),
                prompt,
                scenario,
                examples,
                creatorNotes,
                avatarImageId,
                voiceMode,
                voiceInstructions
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
                    <NavList>
                        {(character ? sectionIds : sectionIdsWithoutImages).map(id => {
                            const tokens = sectionTokens[id];
                            return (
                                <NavItem
                                    key={id}
                                    label={t(`character.fields.${id}`)}
                                    onClick={() => jumpTo(id)}
                                    selected={id === active}
                                    testId={`section-${id}`}
                                >
                                    {tokens !== undefined && tokens > 0 && (
                                        <Typography variant="caption" sx={{fontVariantNumeric: "tabular-nums"}}>
                                            {`~${formatTokens(tokens)}`}
                                        </Typography>
                                    )}
                                </NavItem>
                            );
                        })}
                    </NavList>
                    <Divider />
                    <Typography variant="caption" sx={{px: 1}} data-testid="character-tokens">
                        {t("character.tokens", {tokens: formatTokens(totalTokens)})}
                        {greetings.length > 1 && ` ${t("character.tokensLongestGreeting")}`}
                    </Typography>
                </ScrollArea>
            }
        >
            <PageHeader title={character ? t("character.editTitle") : t("character.newTitle")}>
                <Button variant="text" onClick={cancel} disabled={form.submitting}>
                    {t("common.cancel")}
                </Button>
                <Button variant="contained" data-testid="character-save" {...form.submitButton}>
                    {character ? t("common.save") : t("common.create")}
                </Button>
            </PageHeader>
            <ScrollArea ref={formRef} spacing={2} padding={2} maxWidth="md" data-testid="character-form">
                <Section
                    id="name"
                    drop={{
                        hint: t("character.dropHint"),
                        onFile: file => takeImage(file.name, file.data),
                        disabled: form.submitting
                    }}
                >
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
                        slotProps={{htmlInput: {"aria-label": t("character.fields.name")}}}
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
                        helperText={t("character.fields.promptHelp")}
                        slotProps={{htmlInput: {"aria-label": t("character.fields.prompt")}}}
                        multiline
                        minRows={3}
                        fullWidth
                        testId="character-prompt"
                        {...form.field("prompt")}
                    />
                </Section>
                <Section id="scenario">
                    <TextField
                        helperText={t("character.fields.scenarioHelp")}
                        slotProps={{htmlInput: {"aria-label": t("character.fields.scenario")}}}
                        multiline
                        minRows={2}
                        fullWidth
                        testId="character-scenario"
                        {...form.field("scenario")}
                    />
                </Section>
                <Section id="examples">
                    <TextField
                        helperText={t("character.fields.examplesHelp")}
                        slotProps={{htmlInput: {"aria-label": t("character.fields.examples")}}}
                        multiline
                        minRows={2}
                        fullWidth
                        testId="character-examples"
                        {...form.field("examples")}
                    />
                </Section>
                <Section id="greetings">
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
                    <Typography variant="caption">{t("character.fields.greetingsHelp")}</Typography>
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
                <Section
                    id="voice"
                    spacing={1}
                    // Only while cloning is picked, so an image dropped by mistake is not taken as a clip.
                    drop={
                        form.values.voiceMode === "sample" && character
                            ? {
                                  hint: t("character.voice.dropHint"),
                                  onFile: file => void voiceSample.takeClip(file),
                                  disabled: form.submitting
                              }
                            : undefined
                    }
                    testId="character-voice"
                >
                    <VoiceSection
                        characterId={character?.id}
                        mode={form.values.voiceMode}
                        onModeChange={voiceMode => form.setValues({voiceMode})}
                        instructions={form.values.voiceInstructions}
                        onInstructionsChange={voiceInstructions => form.setValues({voiceInstructions})}
                        sample={voiceSample}
                        disabled={form.submitting}
                    />
                </Section>
                <Section id="creatorNotes">
                    <TextField
                        helperText={t("character.fields.creatorNotesHelp")}
                        slotProps={{htmlInput: {"aria-label": t("character.fields.creatorNotes")}}}
                        multiline
                        minRows={2}
                        fullWidth
                        testId="character-creator-notes"
                        {...form.field("creatorNotes")}
                    />
                </Section>
                {form.submitError && <Alert severity="error">{form.submitError.message}</Alert>}
            </ScrollArea>
        </SidebarLayout>
    );
};
