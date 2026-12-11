import {Alert, Box, Button, CircularProgress, IconButton, MenuItem, Stack, Tooltip, Typography} from "@mui/material";
import React, {Suspense, useState} from "react";
import {useTranslation} from "react-i18next";
import {useLocation, useParams} from "wouter";

import {dbNow} from "../../data/timestamps.ts";
import {useDb} from "../../db/useDb.ts";
import {StoredImage} from "../../images/StoredImage.tsx";
import {isStarting} from "../../llm/ManagedServerStore.ts";
import {useActiveModel} from "../../llm/useActiveModel.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {useManagedServer} from "../../llm/useManagedServer.ts";
import {fallbackUserName} from "../../prompt/macros.ts";
import {startingMemories} from "../../prompt/memories.ts";
import {matchModelProfile} from "../../prompt/modelProfiles.ts";
import {defaultPersonaId} from "../../prompt/personas.ts";
import {languageName} from "../../prompt/promptTexts.ts";
import type {ScenarioSuggestion} from "../../prompt/scenarioCreator.ts";
import {defaultSnippetIds, snippetTexts} from "../../prompt/snippets.ts";
import {composeReminder, composeStartPrompt} from "../../prompt/startPrompt.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {Pager} from "../../ui/Pager.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {CollapsibleField} from "../../ui/form/CollapsibleField.tsx";
import {CollapsibleSection} from "../../ui/form/CollapsibleSection.tsx";
import {FieldRow} from "../../ui/form/FieldRow.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {SparklesIcon, UserIcon, XIcon} from "../../ui/icons/Icons.tsx";
import {CharacterLayout} from "../CharacterLayout.tsx";

import {ScenarioCreatorDialog} from "./ScenarioCreatorDialog.tsx";
import {SnippetPicker} from "./SnippetPicker.tsx";

/**
 * Sets up a conversation before it starts: the prompts are copied from the model profile and the character into local
 * state, can be tweaked, and are written into the new conversation on Start. The greeting becomes its first message, so
 * the user writes their reply on the conversation page with the greeting in view.
 */
export const NewConversationPage: React.FunctionComponent = () => {
    const {characterId} = useParams<{characterId: string}>();
    const db = useDb("character", "conversation", "persona");

    const character = db.findUnique(db.query.selectFrom("character").selectAll().where("id", "=", characterId));
    // The picked persona lives here rather than in the form so the sidebar can show it while the form still loads.
    const [pickedPersonaId, setPickedPersonaId] = useState(() => defaultPersonaId(db, characterId));
    const personas = db.findAll(db.query.selectFrom("persona").selectAll().orderBy("createdAt"));
    // The picked persona may have been deleted from the personas page meanwhile; the select must not show a stale id.
    const persona = personas.find(entry => entry.id === pickedPersonaId) ?? personas[0];

    return (
        <CharacterLayout
            character={character}
            persona={{name: persona?.name ?? fallbackUserName, avatarImageId: persona?.avatarImageId ?? null}}
            backTo={`/characters/${characterId}`}
        >
            {/* The form brings its own header, since the Start button in it needs the form. Errors go to the app's boundary. */}
            <Suspense fallback={<CircularProgress sx={{m: "auto"}} />}>
                <NewConversationContent
                    characterId={characterId}
                    personaId={persona?.id}
                    onPickPersona={setPickedPersonaId}
                />
            </Suspense>
        </CharacterLayout>
    );
};

type FormProps = {
    characterId: string;
    /** Undefined only when every persona has been deleted while this page is open. */
    personaId: string | undefined;
    onPickPersona: (id: string) => void;
};

/** As tall as the header's buttons whatever the font, so the divider lines up with the sidebar's. */
const HeaderTitle: React.FunctionComponent = () => {
    const {t} = useTranslation();
    return (
        <Box
            sx={{
                flexGrow: 1,
                minWidth: 0,
                height: 40,
                display: "flex",
                flexDirection: "column",
                justifyContent: "center"
            }}
        >
            <Typography variant="h3" sx={{lineHeight: 1.2}}>
                {t("conversation.new")}
            </Typography>
            <Typography variant="caption" sx={{display: "block", lineHeight: 1.2}}>
                {t("conversation.start.subtitle")}
            </Typography>
        </Box>
    );
};

/**
 * Shows the form once the model is known. While the llama.cpp the app runs is still starting there is none, and a
 * conversation started then would get no profile, so the page says to wait instead.
 */
const NewConversationContent: React.FunctionComponent<FormProps> = props => {
    const active = useActiveModel();
    const managedServer = useManagedServer();
    const {t} = useTranslation();

    if (active.error && active.connection?.managed && isStarting(managedServer)) {
        return (
            <>
                <PageHeader title={<HeaderTitle />} />
                <ScrollArea padding={2} maxWidth="md">
                    <Alert severity="info" icon={<CircularProgress size={20} />} data-testid="active-model-starting">
                        {t("conversation.activeModel.starting")}
                    </Alert>
                </ScrollArea>
            </>
        );
    }
    return <NewConversationForm {...props} />;
};

/** Which connection, model and profile the conversation will be started with; nothing on failure, the form reports that. */
const ActiveModelCaption: React.FunctionComponent = () => {
    const db = useDb("modelProfile");
    const active = useActiveModel();
    const {t} = useTranslation();
    if (!active.connection || !active.modelId) {
        return null;
    }
    const profile = matchModelProfile(db.findAll(db.query.selectFrom("modelProfile").selectAll()), active.modelNames);

    return (
        <Typography variant="caption" data-testid="active-model">
            {`${active.connection.name} · ${active.modelId} · ${profile?.name ?? t("conversation.start.noProfile")}`}
        </Typography>
    );
};

type StartValues = {
    name: string;
    systemPrompt: string;
    immersionPrompt: string;
    thinkingPrefill: string;
    /** The prompt snippets switched on. */
    snippetIds: string[];
    characterPrompt: string;
    /** The persona's description as it goes into the prompt, editable for this conversation. */
    persona: string;
    scenario: string;
    examples: string;
    greeting: string;
    /** What the replies are written in, as a code or written out; empty for English. */
    language: string;
};

const NewConversationForm: React.FunctionComponent<FormProps> = ({characterId, personaId, onPickPersona}) => {
    const db = useDb(
        "character",
        "conversation",
        "greeting",
        "image",
        "memory",
        "message",
        "modelProfile",
        "persona",
        "promptSnippet",
        "setting"
    );
    const llm = useLlm();
    const [, navigate] = useLocation();
    const {t} = useTranslation();

    // Suspends until the active connection has told us which model it serves, since that picks the profile.
    const active = useActiveModel();
    const retry = () => llm.activeModel.forget();

    const character = db.findUnique(db.query.selectFrom("character").selectAll().where("id", "=", characterId));
    const profiles = db.findAll(db.query.selectFrom("modelProfile").selectAll());
    const profile = active.modelNames ? matchModelProfile(profiles, active.modelNames) : undefined;
    const profilePrompts = {
        systemPrompt: profile?.roleplayPrompt ?? "",
        immersionPrompt: profile?.immersionPrompt ?? "",
        thinkingPrefill: profile?.thinkingPrefill ?? ""
    };

    // The app's language, by its English name since that is what the prompt says; English itself is the empty default.
    const {language: appLanguage} = db.findUnique(db.query.selectFrom("setting").select("language"));
    const personas = db.findAll(db.query.selectFrom("persona").selectAll().orderBy("createdAt"));
    const snippets = db.findAll(db.query.selectFrom("promptSnippet").selectAll().orderBy("sortOrder"));
    const greetings = db.findAll(
        db.query
            .selectFrom("greeting")
            .select(["content", "imageId"])
            .where("characterId", "=", characterId)
            .orderBy("position")
    );
    const [greetingIndex, setGreetingIndex] = useState(0);
    // The picked greeting's picture goes with the message. Held apart from the index since it can be dropped on its own,
    // and a suggested scenario replaces the greeting and the picture with it, while the pager stays where it was.
    const [greetingImageId, setGreetingImageId] = useState(greetings[0]?.imageId ?? null);
    const [creatingScenario, setCreatingScenario] = useState(false);
    const {count: existing} = db.findUnique(
        db.query
            .selectFrom("conversation")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("characterId", "=", characterId)
    );

    const form = useForm<StartValues>({
        initialValues: {
            name: t("conversation.start.defaultName", {number: existing + 1}),
            ...profilePrompts,
            snippetIds: defaultSnippetIds(snippets),
            characterPrompt: character.prompt,
            persona: personas.find(persona => persona.id === personaId)?.description ?? "",
            scenario: character.scenario,
            examples: character.examples,
            greeting: greetings[0]?.content ?? "",
            language: appLanguage === "en" ? "" : languageName(appLanguage)
        },
        validate: {name: value => value.trim() === "" && t("conversation.nameEmpty")},
        onSubmit: values => start(values)
    });
    // The form can be up before the model is known, e.g. until a Retry works, and then gets that model's prompts. A
    // model that is lost again keeps the ones it has.
    const [promptsProfileId, setPromptsProfileId] = useState(profile?.id);
    if (profile && profile.id !== promptsProfileId) {
        setPromptsProfileId(profile.id);
        form.setValues(profilePrompts);
    }
    const personaName = personas.find(persona => persona.id === personaId)?.name ?? fallbackUserName;

    /** Switching persona replaces the description, discarding edits made for the previous one. */
    const pickPersona = (id: string) => {
        onPickPersona(id);
        form.setValues({persona: personas.find(persona => persona.id === id)?.description ?? ""});
    };

    /** A suggested scenario fills in the name, scenario and greeting; the rest of the form stays as it is. */
    const useScenario = (suggestion: ScenarioSuggestion) => {
        form.setValues({name: suggestion.title, scenario: suggestion.scenario, greeting: suggestion.opening});
        setGreetingImageId(null);
        setCreatingScenario(false);
    };

    /** Swaps in another of the character's greetings, discarding edits made to the current one. */
    const pickGreeting = (index: number) => {
        setGreetingIndex(index);
        form.setValues({greeting: greetings[index]?.content ?? ""});
        setGreetingImageId(greetings[index]?.imageId ?? null);
    };

    const start = ({
        name,
        systemPrompt,
        immersionPrompt,
        thinkingPrefill,
        snippetIds,
        characterPrompt,
        persona,
        scenario,
        examples,
        greeting,
        language
    }: StartValues) => {
        const texts = snippetTexts(snippets, snippetIds);
        const prompt = composeStartPrompt({
            systemPrompt,
            language,
            snippets: texts.system,
            characterPrompt,
            persona,
            scenario,
            examples
        });

        using tx = db.transaction();
        const {id} = db.run(
            db.query
                .insertInto("conversation")
                .values({
                    characterId,
                    personaId: personaId ?? null,
                    name: name.trim(),
                    prompt,
                    language: language.trim(),
                    immersionPrompt: immersionPrompt.trim(),
                    reminderPrompt: composeReminder(texts.end),
                    thinkingPrefill: thinkingPrefill.trim(),
                    temperature: profile?.temperature ?? null,
                    samplingParams: profile?.samplingParams ?? null,
                    // A character given a voice is meant to be heard; switched in the conversation's header from there.
                    readAloud: character.voiceMode === "none" ? 0 : 1
                })
                .returning("id")
        );
        // The greeting is the character's first message; without one the conversation opens empty and the user speaks first.
        if (greeting.trim() !== "") {
            const {id: greetingId} = db.run(
                db.query
                    .insertInto("message")
                    .values({
                        conversationId: id,
                        role: "assistant",
                        content: greeting.trim(),
                        shownImageId: greetingImageId,
                        completedAt: dbNow
                    })
                    .returning("id")
            );
            db.run(db.query.updateTable("conversation").set({activeLeafId: greetingId}).where("id", "=", id));
        }
        tx.commit();

        navigate(`/conversations/${id}`, {replace: true});
    };

    return (
        <>
            <PageHeader title={<HeaderTitle />}>
                <ActiveModelCaption />
                <Button variant="contained" data-testid="start-conversation" {...form.submitButton}>
                    {t("conversation.start.start")}
                </Button>
            </PageHeader>
            <ScrollArea padding={2} maxWidth="md" sx={{scrollbarGutter: "stable"}} data-testid="new-conversation-form">
                <Stack spacing={1}>
                    {active.error && (
                        <Alert
                            severity="error"
                            action={
                                <Button color="error" size="small" onClick={retry}>
                                    {t("conversation.activeModel.retry")}
                                </Button>
                            }
                            data-testid="active-model-error"
                        >
                            {active.error}
                        </Alert>
                    )}
                    <TextField label={t("common.name")} fullWidth testId="conversation-name" {...form.field("name")} />

                    {creatingScenario && (
                        <ScenarioCreatorDialog
                            input={{
                                character: {
                                    name: character.name,
                                    prompt: form.values.characterPrompt,
                                    scenario: form.values.scenario,
                                    examples: form.values.examples
                                },
                                user: {name: personaName, description: form.values.persona},
                                memories: startingMemories(db, characterId).map(memory => memory.content)
                            }}
                            language={form.values.language}
                            onUse={useScenario}
                            onClose={() => setCreatingScenario(false)}
                        />
                    )}

                    <Typography variant="caption" sx={{pt: 1}}>
                        {t("conversation.start.model")}
                    </Typography>
                    <CollapsibleField
                        label={t("conversation.prompts.system")}
                        helperText={
                            profile
                                ? t("conversation.start.fromProfile", {name: profile.name})
                                : t("conversation.start.noProfileMatched")
                        }
                        testId="system-prompt"
                        {...form.field("systemPrompt")}
                    />
                    <CollapsibleField
                        label={t("conversation.prompts.immersion")}
                        helperText={t("conversation.start.immersionHelp")}
                        testId="immersion-prompt"
                        {...form.field("immersionPrompt")}
                    />
                    <CollapsibleField
                        label={t("conversation.prompts.thinkingPrefill")}
                        helperText={t("conversation.start.thinkingPrefillHelp")}
                        testId="thinking-prefill"
                        {...form.field("thinkingPrefill")}
                    />

                    <CollapsibleSection
                        label={t("conversation.start.writingRules")}
                        summary={
                            [
                                ...snippets
                                    .filter(snippet => form.values.snippetIds.includes(snippet.id))
                                    .map(snippet => snippet.name),
                                ...(form.values.language.trim() === "" ? [] : [form.values.language.trim()])
                            ].join(", ") || t("common.none")
                        }
                        testId="snippets-toggle"
                    >
                        <SnippetPicker
                            snippets={snippets}
                            enabledIds={form.values.snippetIds}
                            onChange={snippetIds => form.setValues({snippetIds})}
                            disabled={form.submitting}
                        />
                        <TextField
                            label={t("conversation.start.language")}
                            placeholder={t("conversation.start.languageEnglish")}
                            helperText={t("conversation.start.languageHelp")}
                            sx={{maxWidth: 320, mt: 2}}
                            testId="conversation-language"
                            {...form.field("language")}
                        />
                    </CollapsibleSection>

                    <Typography variant="caption" sx={{pt: 1}}>
                        {t("conversation.start.character")}
                    </Typography>
                    <CollapsibleField
                        label={t("conversation.start.characterPrompt")}
                        testId="character-prompt"
                        {...form.field("characterPrompt")}
                    />
                    <CollapsibleField
                        label={t("character.fields.examples")}
                        testId="examples"
                        {...form.field("examples")}
                    />
                    <CollapsibleField
                        label={t("character.fields.scenario")}
                        testId="scenario"
                        {...form.field("scenario")}
                        expandedAction={
                            <Stack direction="row" sx={{justifyContent: "flex-end"}}>
                                <Button
                                    variant="outlined"
                                    startIcon={<SparklesIcon />}
                                    onClick={() => setCreatingScenario(true)}
                                    disabled={form.submitting || !!active.error}
                                    sx={{flexShrink: 0}}
                                    data-testid="create-scenario"
                                >
                                    {t("conversation.start.suggestScenario")}
                                </Button>
                            </Stack>
                        }
                    />
                    <CollapsibleField
                        label={t("conversation.start.greeting")}
                        helperText={t("conversation.start.greetingHelp")}
                        action={
                            greetings.length > 1 && (
                                <Stack direction="row" sx={{alignItems: "center", flexShrink: 0, pr: 0.5}}>
                                    <Pager
                                        index={greetingIndex}
                                        count={greetings.length}
                                        onChange={pickGreeting}
                                        disabled={form.submitting}
                                        testId="greeting"
                                    />
                                </Stack>
                            )
                        }
                        testId="greeting"
                        value={form.values.greeting}
                        onChange={greeting => form.setValues({greeting})}
                        disabled={form.submitting}
                        expandedAction={
                            greetingImageId !== null && (
                                <Stack direction="row" spacing={1} sx={{alignItems: "flex-start"}}>
                                    <StoredImage
                                        imageId={greetingImageId}
                                        width={96}
                                        height={96}
                                        fit="contain"
                                        testId="greeting-image"
                                    />
                                    <Tooltip title={t("conversation.start.withoutPicture")}>
                                        <IconButton
                                            size="small"
                                            onClick={() => setGreetingImageId(null)}
                                            disabled={form.submitting}
                                            data-testid="remove-greeting-image"
                                        >
                                            <XIcon fontSize="inherit" />
                                        </IconButton>
                                    </Tooltip>
                                </Stack>
                            )
                        }
                    />

                    <Typography variant="caption" sx={{pt: 1}}>
                        {t("conversation.start.persona")}
                    </Typography>

                    <CollapsibleField
                        label={t("conversation.start.personaDescription")}
                        testId="persona-description"
                        {...form.field("persona")}
                        expandedAction={
                            <FieldRow>
                                <Select
                                    label={t("conversation.start.persona")}
                                    value={personaId ?? ""}
                                    onChange={pickPersona}
                                    disabled={form.submitting}
                                    sx={{minWidth: 240}}
                                    testId="persona"
                                >
                                    {personas.map(persona => (
                                        <MenuItem key={persona.id} value={persona.id}>
                                            {persona.name}
                                        </MenuItem>
                                    ))}
                                </Select>
                                <Button
                                    variant="outlined"
                                    startIcon={<UserIcon />}
                                    href="/personas"
                                    sx={{flexShrink: 0}}
                                    data-testid="personas"
                                >
                                    {t("nav.personas")}
                                </Button>
                            </FieldRow>
                        }
                    />
                    {form.submitError && <Alert severity="error">{form.submitError.message}</Alert>}
                </Stack>
            </ScrollArea>
        </>
    );
};
