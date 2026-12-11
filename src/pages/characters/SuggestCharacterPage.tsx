import {
    Alert,
    Box,
    Button,
    ButtonBase,
    Card,
    CardContent,
    CircularProgress,
    Divider,
    MenuItem,
    Stack,
    Tooltip,
    Typography
} from "@mui/material";
import React, {Suspense, useRef, useState} from "react";
import {useTranslation} from "react-i18next";
import {useLocation} from "wouter";

import {plainGreetings, replaceGreetings} from "../../characters/greetings.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {MemoryImage} from "../../images/MemoryImage.tsx";
import {readImageInfo} from "../../images/imageInfo.ts";
import {shrinkImage} from "../../images/shrinkImage.ts";
import {imageFileFilters, storeImageFile} from "../../images/storeImageFile.ts";
import {useActiveModel, useActiveModelStore} from "../../llm/useActiveModel.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {
    type CharacterSuggestion,
    maxCharacterSuggestionCount,
    reviseCharacter,
    suggestCharacters,
    type SuggestionImage
} from "../../prompt/characterCreator.ts";
import {fallbackUserName, resolveMacros} from "../../prompt/macros.ts";
import {CardSection} from "../../ui/CardSection.tsx";
import {FileDropArea} from "../../ui/FileDropArea.tsx";
import {NavItem, NavList} from "../../ui/NavList.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {SidebarLayout} from "../../ui/SidebarLayout.tsx";
import {SuggestionCard} from "../../ui/SuggestionCard.tsx";
import {Checkbox} from "../../ui/form/Checkbox.tsx";
import {FieldRow} from "../../ui/form/FieldRow.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {ImageIcon, SparklesIcon} from "../../ui/icons/Icons.tsx";
import {ExampleDialogue} from "../../ui/message/ExampleDialogue.tsx";
import {MessageText} from "../../ui/message/MessageText.tsx";
import {sectionAttribute, useActiveSection} from "../../ui/useActiveSection.ts";
import {useDocumentTitle} from "../../ui/useDocumentTitle.ts";
import {useRequestSignal} from "../../ui/useRequestSignal.ts";
import {CharacterPortrait} from "../CharacterPortrait.tsx";
import {ImageLightbox} from "../ImageLightbox.tsx";

const counts = Array.from({length: maxCharacterSuggestionCount}, (_, i) => String(i + 1));

const maxEarlierNames = 40;

const plateWidth = 120;
const plateAspect = 3 / 2;

type PickedImage = {
    /** The file as it was picked, which the character is given and the lightbox opens. */
    file: {name: string; data: Uint8Array; mimeType: string; width: number; height: number};
    /** The same picture scaled down for the model, whose bytes go along with every request. */
    forModel: SuggestionImage;
};

/**
 * Lets the model suggest whole characters, optionally built from a picture. Each suggestion can be changed with a line
 * of instruction before one is taken, which creates the character right away, like an imported card, with the edit page
 * one click away.
 */
export const SuggestCharacterPage: React.FunctionComponent = () => {
    const db = useDb("setting", "character", "greeting", "image", "persona");
    const llm = useLlm();
    const activeModel = useActiveModelStore();
    const [, navigate] = useLocation();
    const {language} = db.findUnique(db.query.selectFrom("setting").select("language"));
    const personas = db.findAll(db.query.selectFrom("persona").selectAll().orderBy("createdAt"));
    const [pickedPersonaId, setPickedPersonaId] = useState<string | undefined>(undefined);
    // The oldest persona is the one every database starts with; the picked one may have been deleted meanwhile.
    const persona = personas.find(entry => entry.id === pickedPersonaId) ?? personas[0];
    const [wish, setWish] = useState("");
    const [count, setCount] = useState("2");
    const [seeds, setSeeds] = useState(true);
    const [image, setImage] = useState<PickedImage | undefined>(undefined);
    const [suggesting, setSuggesting] = useState(false);
    const [suggestError, setSuggestError] = useState<string | undefined>(undefined);
    const [imageError, setImageError] = useState<string | undefined>(undefined);
    const [suggestions, setSuggestions] = useState<CharacterSuggestion[]>([]);
    // The characters made from suggestions without leaving the page, by the suggestion's index.
    const [createdIds, setCreatedIds] = useState<Record<number, string>>({});
    // Names from earlier batches this visit, which the next request rules out. Never shown.
    const [earlierNames, setEarlierNames] = useState<string[]>([]);
    const {t} = useTranslation();
    const request = useRequestSignal();
    const cardsRef = useRef<HTMLDivElement>(null);
    const {active, jumpTo} = useActiveSection(
        cardsRef,
        suggestions.map((_, index) => String(index))
    );
    useDocumentTitle(t("creator.character.title"));

    const clearSuggestions = () => {
        setSuggestions([]);
        setCreatedIds({});
    };

    const suggest = async () => {
        const signal = request.start();
        setSuggesting(true);
        setSuggestError(undefined);
        const ruledOut = [...earlierNames, ...suggestions.map(s => s.name)].slice(-maxEarlierNames);
        setEarlierNames(ruledOut);
        clearSuggestions();
        try {
            setSuggestions(
                await suggestCharacters(
                    llm,
                    {
                        wish,
                        count: Number(count),
                        language,
                        image: image?.forModel,
                        persona: persona?.description ?? "",
                        seeds,
                        earlierNames: ruledOut
                    },
                    setSuggestions,
                    signal
                )
            );
        } catch (error) {
            if (!signal.aborted) {
                setSuggestError(errorMessage(error));
            }
        } finally {
            setSuggesting(false);
        }
    };

    /**
     * Takes a picked or dropped file as the picture. Only sent to the model until a suggestion is taken, so a changed
     * mind needs no cleanup. Waits for the model to be known rather than suspending the page, since a drop can come
     * before that.
     */
    const addImage = async (name: string, data: Uint8Array) => {
        if (suggesting) {
            return;
        }
        const {acceptsImages} = await activeModel.promise();
        if (!acceptsImages) {
            setImageError(t("conversation.composer.cannotSeeImages"));
            return;
        }
        const info = readImageInfo(data);
        // A file with a valid header can still fail to decode when it is scaled down.
        const shrunk = info && (await shrinkImage(name, data).catch(() => undefined));
        const shrunkInfo = shrunk && readImageInfo(shrunk.data);
        if (!info || !shrunk || !shrunkInfo) {
            setImageError(t("common.unsupportedImage"));
            return;
        }
        setImageError(undefined);
        clearSuggestions();
        setImage({
            file: {name, data, mimeType: info.mimeType, width: info.width, height: info.height},
            forModel: {name: shrunk.name, data: shrunk.data, mimeType: shrunkInfo.mimeType}
        });
    };

    const pickImage = async () => {
        const file = await window.files.openFile({
            title: t("common.chooseImageDialogTitle"),
            filters: imageFileFilters
        });
        if (file) {
            await addImage(file.name, file.data);
        }
    };

    const removeImage = () => {
        clearSuggestions();
        setImage(undefined);
    };

    // A changed suggestion can be taken again, as another character.
    const replaceSuggestion = (index: number, revised: CharacterSuggestion) => {
        setSuggestions(current => current.map((s, i) => (i === index ? revised : s)));
        setCreatedIds(({[index]: _, ...others}) => others);
    };

    const createCharacter = ({greetings, ...values}: CharacterSuggestion): string => {
        using tx = db.transaction();
        const avatarImageId = image ? storeImageFile(db, image.file.name, image.file.data) : null;
        const {id} = db.run(
            db.query
                .insertInto("character")
                .values({...values, avatarImageId})
                .returning("id")
        );
        replaceGreetings(db, id, plainGreetings(greetings));
        tx.commit();
        return id;
    };

    const handleUse = (suggestion: CharacterSuggestion) =>
        navigate(`/characters/${createCharacter(suggestion)}`, {replace: true});

    const handleUseAndStay = (index: number, suggestion: CharacterSuggestion) => {
        const id = createCharacter(suggestion);
        setCreatedIds(current => ({...current, [index]: id}));
    };

    const hasCreated = Object.keys(createdIds).length > 0;
    const hasUnusedSuggestions = suggesting || suggestions.some((_, index) => !createdIds[index]);

    return (
        <SidebarLayout
            title=""
            backTo="/"
            backDisabledReason={hasUnusedSuggestions ? t("creator.character.useOrCancelFirst") : undefined}
            sidebarTestId="suggest-character-sidebar"
            sidebar={
                <ScrollArea padding={1}>
                    <NavList>
                        {suggestions.map((suggestion, index) => (
                            <NavItem
                                key={index}
                                label={suggestion.name}
                                onClick={() => jumpTo(String(index))}
                                selected={String(index) === active}
                                testId={`suggestion-${index}`}
                            />
                        ))}
                    </NavList>
                </ScrollArea>
            }
        >
            <FileDropArea
                hint={t("creator.character.dropHint")}
                onFiles={files => {
                    const [file] = files;
                    if (file) {
                        void addImage(file.name, file.data);
                    }
                }}
                disabled={suggesting}
                data-testid="suggest-character-page"
            >
                <PageHeader title={t("creator.character.title")}>
                    <Button variant="text" href="/" data-testid="cancel-suggesting">
                        {hasCreated ? t("common.close") : t("common.cancel")}
                    </Button>
                    <Button
                        variant="contained"
                        startIcon={<SparklesIcon />}
                        onClick={() => void suggest()}
                        loading={suggesting}
                        data-testid="suggest-characters"
                    >
                        {suggestions.length === 0 ? t("creator.character.suggest") : t("creator.suggestAgain")}
                    </Button>
                </PageHeader>
                <ScrollArea ref={cardsRef} padding={2} spacing={2} maxWidth="md" data-testid="character-suggestions">
                    <Typography color="text.secondary">{t("creator.character.intro")}</Typography>
                    <Suspense
                        fallback={
                            <ImagePicker image={image} enabled={false} onPick={pickImage} onRemove={removeImage} />
                        }
                    >
                        <SeeingImagePicker image={image} busy={suggesting} onPick={pickImage} onRemove={removeImage} />
                    </Suspense>
                    {imageError && (
                        <Alert severity="error" onClose={() => setImageError(undefined)} data-testid="image-error">
                            {imageError}
                        </Alert>
                    )}
                    <Box>
                        <FieldRow>
                            <TextField
                                label={t("creator.character.wish")}
                                helperText={t("creator.wishHelp")}
                                value={wish}
                                onChange={setWish}
                                onSubmit={() => void suggest()}
                                disabled={suggesting}
                                fullWidth
                                autoFocus
                                testId="character-wish"
                            />
                            <Select
                                label={t("conversation.start.persona")}
                                value={persona?.id ?? ""}
                                onChange={setPickedPersonaId}
                                disabled={suggesting}
                                sx={{minWidth: 160}}
                                testId="character-persona"
                            >
                                {personas.map(entry => (
                                    <MenuItem key={entry.id} value={entry.id}>
                                        {entry.name}
                                    </MenuItem>
                                ))}
                            </Select>
                            <Select
                                label={t("creator.count")}
                                value={count}
                                onChange={setCount}
                                disabled={suggesting}
                                sx={{minWidth: 110}}
                            >
                                {counts.map(n => (
                                    <MenuItem key={n} value={n}>
                                        {n}
                                    </MenuItem>
                                ))}
                            </Select>
                        </FieldRow>
                        <Tooltip title={t("creator.character.randomizeHelp")} placement="bottom-start">
                            <Box sx={{alignSelf: "flex-start"}}>
                                <Checkbox
                                    label={t("creator.character.randomize")}
                                    value={seeds}
                                    onChange={setSeeds}
                                    disabled={suggesting}
                                    testId="character-seeds"
                                />
                            </Box>
                        </Tooltip>
                    </Box>

                    {suggestError && (
                        <Alert severity="error" onClose={() => setSuggestError(undefined)} data-testid="suggest-error">
                            {suggestError}
                        </Alert>
                    )}
                    {suggestions.map((suggestion, index) => (
                        // The scroll margin keeps the page padding when jumped to from the sidebar.
                        <Box
                            key={index}
                            {...{[sectionAttribute]: String(index)}}
                            sx={{scrollMarginTop: 16, "& > *": {flexShrink: 0}}}
                        >
                            <CharacterSuggestionCard
                                suggestion={suggestion}
                                userName={persona?.name ?? fallbackUserName}
                                language={language}
                                createdId={createdIds[index]}
                                onRevised={revised => replaceSuggestion(index, revised)}
                                onUse={() => handleUse(suggestion)}
                                onUseAndStay={() => handleUseAndStay(index, suggestion)}
                            />
                        </Box>
                    ))}
                    {suggesting && (
                        <Card data-testid="suggesting">
                            <CardContent>
                                <Stack direction="row" spacing={2} sx={{alignItems: "center"}}>
                                    <CircularProgress size={24} />
                                    <Typography color="text.secondary">
                                        {t("creator.character.progress", {
                                            current: Math.min(suggestions.length + 1, Number(count)),
                                            total: count
                                        })}
                                    </Typography>
                                </Stack>
                            </CardContent>
                        </Card>
                    )}
                </ScrollArea>
            </FileDropArea>
        </SidebarLayout>
    );
};

const CharacterSuggestionCard: React.FunctionComponent<{
    suggestion: CharacterSuggestion;
    /** The picked persona's name, which the preview shows for {{user}}. */
    userName: string;
    language: string;
    /** The character this suggestion was made into while staying on the page. */
    createdId: string | undefined;
    onRevised: (suggestion: CharacterSuggestion) => void;
    onUse: () => void;
    onUseAndStay: () => void;
}> = ({suggestion, userName, language, createdId, onRevised, onUse, onUseAndStay}) => {
    const llm = useLlm();
    const {t} = useTranslation();
    const names = {char: suggestion.name, user: userName};

    return (
        <SuggestionCard
            title={suggestion.name}
            changePlaceholder={t("creator.character.changePlaceholder")}
            onRevise={async (instruction, signal) =>
                onRevised(await reviseCharacter(llm, suggestion, instruction, language, signal))
            }
            onUse={onUse}
            onUseAndStay={onUseAndStay}
            usedAction={
                createdId && (
                    <Button variant="outlined" href={`/characters/${createdId}`} data-testid="open-created-character">
                        {t("creator.character.open")}
                    </Button>
                )
            }
            testId="character-suggestion"
        >
            <CardSection label={t("character.fields.prompt")}>
                <Typography sx={{whiteSpace: "pre-wrap", userSelect: "text"}}>
                    {resolveMacros(suggestion.prompt, names)}
                </Typography>
            </CardSection>
            {suggestion.scenario !== "" && (
                <>
                    <Divider />
                    <CardSection label={t("character.fields.scenario")}>
                        <Typography sx={{whiteSpace: "pre-wrap", userSelect: "text"}}>
                            {resolveMacros(suggestion.scenario, names)}
                        </Typography>
                    </CardSection>
                </>
            )}
            {suggestion.examples !== "" && (
                <>
                    <Divider />
                    <CardSection label={t("character.fields.examples")}>
                        <ExampleDialogue text={resolveMacros(suggestion.examples, names)} />
                    </CardSection>
                </>
            )}
            {suggestion.greetings.length > 0 && (
                <>
                    <Divider />
                    <CardSection label={t("character.fields.greeting", {count: suggestion.greetings.length})}>
                        {suggestion.greetings.map((greeting, index) => (
                            <MessageText key={index} text={resolveMacros(greeting, names)} />
                        ))}
                    </CardSection>
                </>
            )}
        </SuggestionCard>
    );
};

/**
 * The picture the suggestions are built from, as the avatar it becomes: the same plate and button as on the edit page.
 * The plate is empty rather than an initial, since there is no name yet.
 */
const ImagePicker: React.FunctionComponent<{
    image: PickedImage | undefined;
    /** Off while the active model is unknown or cannot see pictures. */
    enabled: boolean;
    busy?: boolean;
    onPick: () => void;
    onRemove: () => void;
}> = ({image, enabled, busy = false, onPick, onRemove}) => {
    const [open, setOpen] = useState(false);
    const {t} = useTranslation();

    return (
        <Stack direction="row" spacing={2} sx={{alignItems: "flex-end"}}>
            {image && (
                <>
                    <ButtonBase onClick={() => setOpen(true)} sx={{display: "block"}}>
                        <MemoryImage
                            data={image.file.data}
                            mimeType={image.file.mimeType}
                            alt={image.file.name}
                            width={plateWidth}
                            height={plateWidth * plateAspect}
                            align="top"
                            testId="character-image-preview"
                        />
                    </ButtonBase>
                    {open && (
                        <ImageLightbox
                            width={image.file.width}
                            height={image.file.height}
                            onClose={() => setOpen(false)}
                        >
                            <MemoryImage
                                data={image.file.data}
                                mimeType={image.file.mimeType}
                                alt={image.file.name}
                                width="100%"
                                height="100%"
                                fit="contain"
                            />
                        </ImageLightbox>
                    )}
                </>
            )}
            {!image && <CharacterPortrait imageId={null} name="" width={plateWidth} testId="character-image-plate" />}
            <Tooltip title={enabled ? "" : t("conversation.composer.cannotSeeImages")}>
                <span>
                    <Button
                        variant="outlined"
                        startIcon={<ImageIcon />}
                        onClick={onPick}
                        disabled={!enabled || busy}
                        data-testid="character-pick-image"
                    >
                        {t("common.chooseImage")}
                    </Button>
                </span>
            </Tooltip>
            {image && (
                <Button variant="text" onClick={onRemove} disabled={busy} data-testid="remove-character-image">
                    {t("conversation.composer.removeImage")}
                </Button>
            )}
        </Stack>
    );
};

/** The picker once the active model is known, which decides whether it takes pictures. Suspends until then. */
const SeeingImagePicker: React.FunctionComponent<{
    image: PickedImage | undefined;
    busy: boolean;
    onPick: () => void;
    onRemove: () => void;
}> = ({image, busy, onPick, onRemove}) => {
    const active = useActiveModel();
    return (
        <ImagePicker
            image={image}
            enabled={Boolean(active.acceptsImages)}
            busy={busy}
            onPick={onPick}
            onRemove={onRemove}
        />
    );
};
