import {Alert, Box, Button, CircularProgress, Divider, MenuItem, Stack, Typography} from "@mui/material";
import {Suspense, useState} from "react";
import {useLocation, useParams} from "wouter";

import {dbNow} from "../../data/timestamps.ts";
import {useDb} from "../../db/DatabaseProvider.ts";
import {storeImageFile} from "../../images/storeImageFile.ts";
import {useActiveModel} from "../../llm/ActiveModelProvider.ts";
import {useLlm} from "../../llm/LlmProvider.ts";
import {fallbackUserName} from "../../prompt/macros.ts";
import {startingMemories} from "../../prompt/memories.ts";
import {matchModelProfile} from "../../prompt/modelProfiles.ts";
import {defaultPersonaId, personaPromptPart} from "../../prompt/personas.ts";
import type {ScenarioSuggestion} from "../../prompt/scenarioCreator.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {Pager} from "../../ui/Pager.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {FieldRow} from "../../ui/form/FieldRow.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {SparklesIcon, UserIcon} from "../../ui/icons/Icons.tsx";
import {PortraitAvatar} from "../PortraitAvatar.tsx";

import {type Attachment, Composer} from "./Composer.tsx";
import {ScenarioCreatorDialog} from "./ScenarioCreatorDialog.tsx";

/**
 * Sets up a conversation before it starts: the prompts are copied from the model profile and character into local state,
 * can be tweaked, and are written into the new conversation when the first message is sent.
 */
export const NewConversationPage = () => {
    const {characterId} = useParams<{characterId: string}>();
    const db = useDb("character");

    const character = db.findUnique(db.query.selectFrom("character").selectAll().where("id", "=", characterId));

    return (
        <Stack sx={{flexGrow: 1, minHeight: 0}}>
            <PageHeader
                backTo={`/characters/${characterId}`}
                avatar={<PortraitAvatar imageId={character.avatarImageId} name={character.name} />}
                title={
                    <Box sx={{flexGrow: 1, minWidth: 0}}>
                        <Typography variant="h3">New conversation</Typography>
                        <Typography variant="caption" color="text.secondary">
                            {character.name}
                        </Typography>
                    </Box>
                }
            >
                {/* Shows nothing until the model is known, and nothing at all on failure since the form reports that. */}
                <Suspense>
                    <ActiveModelCaption />
                </Suspense>
            </PageHeader>
            {/* Only the form waits for the model, so the header stays put while it loads. Errors go to the app's boundary. */}
            <Suspense fallback={<CircularProgress sx={{m: "auto"}} />}>
                <NewConversationForm characterId={characterId} />
            </Suspense>
        </Stack>
    );
};

/** Which connection, model and profile the conversation will be started with. */
const ActiveModelCaption = () => {
    const db = useDb("modelProfile");
    const active = useActiveModel();
    if (!active.connection || !active.modelId) {
        return null;
    }
    const profile = matchModelProfile(db.findAll(db.query.selectFrom("modelProfile").selectAll()), active.modelNames);

    return (
        <Typography variant="caption" color="text.secondary" data-testid="active-model">
            {`${active.connection.name} · ${active.modelId} · ${profile?.name ?? "No profile"}`}
        </Typography>
    );
};

type StartValues = {
    name: string;
    systemPrompt: string;
    immersionPrompt: string;
    characterPrompt: string;
    /** Undefined only when every persona has been deleted while this page is open. */
    personaId: string | undefined;
    /** The persona's description as it goes into the prompt, editable for this conversation. */
    persona: string;
    scenario: string;
    examples: string;
    greeting: string;
    message: string;
    attachment: Attachment | undefined;
};

const NewConversationForm = ({characterId}: {characterId: string}) => {
    const db = useDb("character", "conversation", "image", "memory", "message", "modelProfile", "persona");
    const llm = useLlm();
    const [, navigate] = useLocation();

    // Suspends until the active connection has told us which model it serves, since that picks the profile.
    const active = useActiveModel();
    const retry = () => llm.activeModel.forget();

    const character = db.findUnique(db.query.selectFrom("character").selectAll().where("id", "=", characterId));
    const profiles = db.findAll(db.query.selectFrom("modelProfile").selectAll());
    const profile = active.modelNames ? matchModelProfile(profiles, active.modelNames) : undefined;

    const personas = db.findAll(db.query.selectFrom("persona").selectAll().orderBy("createdAt"));
    const {greetings} = character;
    const [greetingIndex, setGreetingIndex] = useState(0);
    const [creatingScenario, setCreatingScenario] = useState(false);
    const {count: existing} = db.findUnique(
        db.query
            .selectFrom("conversation")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("characterId", "=", characterId)
    );

    // Only the first render's value is used, like the other initial values.
    const initialPersonaId = defaultPersonaId(db, characterId);
    // The composer's text is not a field, so it arrives as an override when submitting.
    const form = useForm<StartValues>({
        initialValues: {
            name: `Conversation ${existing + 1}`,
            systemPrompt: profile?.roleplayPrompt ?? "",
            immersionPrompt: profile?.immersionPrompt ?? "",
            characterPrompt: character.prompt,
            personaId: initialPersonaId,
            persona: personas.find(persona => persona.id === initialPersonaId)?.description ?? "",
            scenario: character.scenario,
            examples: character.examples,
            greeting: greetings[0] ?? "",
            message: "",
            attachment: undefined
        },
        validate: {name: value => value.trim() === "" && "The name cannot be empty."},
        onSubmit: values => start(values)
    });
    // The picked persona may have been deleted from the personas page meanwhile; the select must not show a stale id.
    const personaId = personas.some(persona => persona.id === form.values.personaId)
        ? form.values.personaId
        : personas[0]?.id;
    const personaName = personas.find(persona => persona.id === personaId)?.name ?? fallbackUserName;

    /** Switching persona replaces the description, discarding edits made for the previous one. */
    const pickPersona = (id: string) => {
        form.setValues({personaId: id, persona: personas.find(persona => persona.id === id)?.description ?? ""});
    };

    /** A suggested scenario fills in the name, scenario and greeting; the rest of the form stays as it is. */
    const useScenario = (suggestion: ScenarioSuggestion) => {
        form.setValues({name: suggestion.title, scenario: suggestion.scenario, greeting: suggestion.opening});
        setCreatingScenario(false);
    };

    /** Swaps in another of the character's greetings, discarding edits made to the current one. */
    const pickGreeting = (index: number) => {
        setGreetingIndex(index);
        form.setValues({greeting: greetings[index] ?? ""});
    };

    const start = ({
        name,
        systemPrompt,
        immersionPrompt,
        characterPrompt,
        persona,
        scenario,
        examples,
        greeting,
        message: content,
        attachment
    }: StartValues) => {
        const prompt = [
            systemPrompt,
            characterPrompt,
            personaPromptPart(persona),
            scenario.trim() === "" ? "" : `Scenario: ${scenario}`,
            examples.trim() === "" ? "" : `Example dialogue:\n${examples}`
        ]
            .map(part => part.trim())
            .filter(part => part !== "")
            .join("\n\n");

        using tx = db.transaction();
        const {id} = db.run(
            db.query
                .insertInto("conversation")
                .values({
                    characterId,
                    personaId: personaId ?? null,
                    name: name.trim(),
                    prompt,
                    immersionPrompt: immersionPrompt.trim(),
                    temperature: profile?.temperature ?? null,
                    samplingParams: profile?.samplingParams ?? null
                })
                .returning("id")
        );
        let parentId: string | null = null;
        if (greeting.trim() !== "") {
            parentId = db.run(
                db.query
                    .insertInto("message")
                    .values({conversationId: id, role: "assistant", content: greeting.trim(), completedAt: dbNow})
                    .returning("id")
            ).id;
        }
        const {id: userMessageId} = db.run(
            db.query
                .insertInto("message")
                .values({
                    conversationId: id,
                    role: "user",
                    parentId,
                    content,
                    attachmentImageId: attachment ? storeImageFile(db, attachment.name, attachment.data) : null,
                    completedAt: dbNow
                })
                .returning("id")
        );
        db.run(db.query.updateTable("conversation").set({activeLeafId: userMessageId}).where("id", "=", id));
        tx.commit();

        void llm.reply(userMessageId);
        navigate(`/conversations/${id}`, {replace: true});
    };

    return (
        <>
            <ScrollArea spacing={2} padding={2} data-testid="new-conversation-form">
                {active.error && (
                    <Alert
                        severity="error"
                        action={
                            <Button color="error" size="small" onClick={retry}>
                                Retry
                            </Button>
                        }
                        data-testid="active-model-error"
                    >
                        {active.error}
                    </Alert>
                )}
                <FieldRow>
                    <TextField label="Name" fullWidth testId="conversation-name" {...form.field("name")} />
                    <Button
                        variant="outlined"
                        startIcon={<SparklesIcon />}
                        onClick={() => setCreatingScenario(true)}
                        disabled={form.submitting || !!active.error}
                        sx={{flexShrink: 0}}
                        data-testid="create-scenario"
                    >
                        Create scenario
                    </Button>
                </FieldRow>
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
                        onUse={useScenario}
                        onClose={() => setCreatingScenario(false)}
                    />
                )}
                <TextField
                    label="System prompt"
                    helperText={profile ? `From the ${profile.name} profile.` : "No model profile matched."}
                    multiline
                    minRows={2}
                    fullWidth
                    testId="system-prompt"
                    {...form.field("systemPrompt")}
                />
                <TextField
                    label="Immersion prompt"
                    helperText="Keeps the model in the fiction. Sent last, also to the character and scenario creators."
                    multiline
                    minRows={2}
                    fullWidth
                    testId="immersion-prompt"
                    {...form.field("immersionPrompt")}
                />
                <TextField
                    label="Character prompt"
                    multiline
                    minRows={2}
                    fullWidth
                    testId="character-prompt"
                    {...form.field("characterPrompt")}
                />
                <FieldRow>
                    <Select
                        label="Persona"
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
                        href="/settings/personas"
                        sx={{flexShrink: 0}}
                        data-testid="personas"
                    >
                        Personas
                    </Button>
                </FieldRow>
                <TextField
                    label="Persona description"
                    helperText={`Who ${personaName} is, for the model. Copied from the persona; changes here only apply to this conversation.`}
                    multiline
                    minRows={1}
                    fullWidth
                    testId="persona-description"
                    {...form.field("persona")}
                />
                <TextField
                    label="Scenario"
                    multiline
                    minRows={1}
                    fullWidth
                    testId="scenario"
                    {...form.field("scenario")}
                />
                <TextField
                    label="Example dialogue"
                    multiline
                    minRows={1}
                    fullWidth
                    testId="examples"
                    {...form.field("examples")}
                />
                <Stack spacing={0.5}>
                    <Stack direction="row" spacing={1} sx={{alignItems: "center"}}>
                        <Typography variant="caption" color="text.secondary" sx={{flexGrow: 1}}>
                            Greeting
                        </Typography>
                        {greetings.length > 1 && (
                            <Pager
                                index={greetingIndex}
                                count={greetings.length}
                                onChange={pickGreeting}
                                testId="greeting"
                            />
                        )}
                    </Stack>
                    <TextField
                        helperText="Opens the conversation as the character. Leave empty to speak first."
                        multiline
                        minRows={2}
                        fullWidth
                        testId="greeting"
                        {...form.field("greeting")}
                    />
                </Stack>
                {form.submitError && <Alert severity="error">{form.submitError.message}</Alert>}
            </ScrollArea>
            <Divider />
            <Composer
                onSend={(message, attachment) => void form.submit({message, attachment})}
                disabled={llm.generation !== undefined || form.submitting}
                placeholder="Write the first message"
            />
        </>
    );
};
