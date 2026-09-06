import {Alert, Box, Button, CircularProgress, Divider, IconButton, Stack, Typography} from "@mui/material";
import {Suspense, use, useState} from "react";
import {useLocation, useParams} from "wouter";

import {dbNow} from "../data/timestamps.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import {storeImageFile} from "../images/storeImageFile.ts";
import {useLlm} from "../llm/LlmProvider.ts";
import {startingMemories} from "../llm/memories.ts";
import {matchModelProfile} from "../llm/modelProfiles.ts";
import type {ScenarioSuggestion} from "../llm/scenarioCreator.ts";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {FieldRow} from "../ui/form/FieldRow.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {useForm} from "../ui/form/useForm.ts";
import {ChevronLeftIcon, ChevronRightIcon, SparklesIcon} from "../ui/icons/Icons.tsx";

import {Avatar} from "./Avatar.tsx";
import {type Attachment, Composer} from "./Composer.tsx";
import {PageHeader} from "./PageHeader.tsx";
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
                avatar={<Avatar imageId={character.avatarImageId} name={character.name} />}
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
    const llm = useLlm();
    const active = use(llm.activeModel());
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
    characterPrompt: string;
    scenario: string;
    examples: string;
    greeting: string;
    message: string;
    attachment: Attachment | undefined;
};

const NewConversationForm = ({characterId}: {characterId: string}) => {
    const db = useDb("character", "conversation", "image", "memory", "message", "modelProfile");
    const llm = useLlm();
    const [, navigate] = useLocation();

    // Suspends until the active connection has told us which model it serves, since that picks the profile.
    const active = use(llm.activeModel());
    const [, rerender] = useState(0);
    const retry = () => {
        llm.forgetActiveModel();
        rerender(n => n + 1);
    };

    const character = db.findUnique(db.query.selectFrom("character").selectAll().where("id", "=", characterId));
    const profiles = db.findAll(db.query.selectFrom("modelProfile").selectAll());
    const profile = active.modelNames ? matchModelProfile(profiles, active.modelNames) : undefined;

    const {greetings} = character;
    const [greetingIndex, setGreetingIndex] = useState(0);
    const [creatingScenario, setCreatingScenario] = useState(false);
    const {count: existing} = db.findUnique(
        db.query
            .selectFrom("conversation")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("characterId", "=", characterId)
    );

    // The composer's text is not a field, so it arrives as an override when submitting.
    const form = useForm<StartValues>({
        initialValues: {
            name: `Conversation ${existing + 1}`,
            systemPrompt: profile?.prompt ?? "",
            characterPrompt: character.prompt,
            scenario: character.scenario,
            examples: character.examples,
            greeting: greetings[0] ?? "",
            message: "",
            attachment: undefined
        },
        validate: {name: value => value.trim() === "" && "The name cannot be empty."},
        onSubmit: values => start(values)
    });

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
        characterPrompt,
        scenario,
        examples,
        greeting,
        message: content,
        attachment
    }: StartValues) => {
        const prompt = [
            systemPrompt,
            characterPrompt,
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
                    name: name.trim(),
                    prompt,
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
                    label="Character prompt"
                    multiline
                    minRows={2}
                    fullWidth
                    testId="character-prompt"
                    {...form.field("characterPrompt")}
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
                            <>
                                <IconButton
                                    size="small"
                                    onClick={() => pickGreeting(greetingIndex - 1)}
                                    disabled={greetingIndex === 0}
                                    data-testid="previous-greeting"
                                >
                                    <ChevronLeftIcon fontSize="inherit" />
                                </IconButton>
                                <Typography variant="caption" data-testid="greeting-position">
                                    {`${greetingIndex + 1} / ${greetings.length}`}
                                </Typography>
                                <IconButton
                                    size="small"
                                    onClick={() => pickGreeting(greetingIndex + 1)}
                                    disabled={greetingIndex === greetings.length - 1}
                                    data-testid="next-greeting"
                                >
                                    <ChevronRightIcon fontSize="inherit" />
                                </IconButton>
                            </>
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
