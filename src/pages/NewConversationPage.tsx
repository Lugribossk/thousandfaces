import {Suspense, use, useState} from "react";
import {useLocation, useParams} from "wouter";

import {dbNow} from "../data/timestamps.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import {useLlm} from "../llm/LlmProvider.ts";
import {matchModelProfile} from "../llm/modelProfiles.ts";
import {Alert} from "../ui/Alert.tsx";
import {Box} from "../ui/Box.tsx";
import {Divider} from "../ui/Divider.tsx";
import {LoadingIndicator} from "../ui/LoadingIndicator.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {Stack} from "../ui/Stack.tsx";
import {Typography} from "../ui/Typography.tsx";
import {Button} from "../ui/button/Button.tsx";
import {IconButton} from "../ui/button/IconButton.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {useForm} from "../ui/form/useForm.ts";
import {ArrowLeftIcon} from "../ui/icons/Icons.tsx";

import {Avatar} from "./Avatar.tsx";
import {Composer} from "./Composer.tsx";

/**
 * Sets up a conversation before it starts: the prompts are copied from the model profile and character into local state,
 * can be tweaked, and are written into the new conversation when the first message is sent.
 */
export const NewConversationPage = () => {
    const {characterId} = useParams<{characterId: string}>();
    const db = useDb("character");
    const [, navigate] = useLocation();

    const character = db.findUnique(db.query.selectFrom("character").selectAll().where("id", "=", characterId));

    return (
        <Box style={{flexGrow: 1, minHeight: 0}}>
            <Stack direction="row" spacing={1} style={{alignItems: "center", px: 2, py: 1.5}}>
                <IconButton onClick={() => navigate(`/characters/${characterId}`)} testId="back">
                    <ArrowLeftIcon />
                </IconButton>
                <Avatar imageId={character.avatarImageId} name={character.name} />
                <Box style={{flexGrow: 1, minWidth: 0}}>
                    <Typography variant="h3">New conversation</Typography>
                    <Typography variant="caption">{character.name}</Typography>
                </Box>
                {/* Shows nothing until the model is known, and nothing at all on failure since the form reports that. */}
                <Suspense>
                    <ActiveModelCaption />
                </Suspense>
            </Stack>
            <Divider />
            {/* Only the form waits for the model, so the header stays put while it loads. Errors go to the app's boundary. */}
            <Suspense fallback={<LoadingIndicator />}>
                <NewConversationForm characterId={characterId} />
            </Suspense>
        </Box>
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
    const profile = matchModelProfile(db.findAll(db.query.selectFrom("modelProfile").selectAll()), active.modelId);

    return (
        <Typography variant="caption" testId="active-model">
            {`${active.connection.name} · ${active.modelId} · ${profile?.name ?? "No profile"}`}
        </Typography>
    );
};

const NewConversationForm = ({characterId}: {characterId: string}) => {
    const db = useDb("character", "conversation", "message", "modelProfile");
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
    const profile = active.modelId ? matchModelProfile(profiles, active.modelId) : undefined;

    // The composer's text is not a field, so it arrives as an override when submitting.
    const form = useForm({
        initialValues: {
            systemPrompt: profile?.prompt ?? "",
            characterPrompt: character.prompt,
            firstMessage: character.firstMessage,
            message: ""
        },
        onSubmit: ({systemPrompt, characterPrompt, firstMessage, message}) =>
            start(systemPrompt, characterPrompt, firstMessage, message)
    });

    const start = (systemPrompt: string, characterPrompt: string, firstMessage: string, content: string) => {
        const prompt = [systemPrompt, characterPrompt]
            .map(part => part.trim())
            .filter(part => part !== "")
            .join("\n\n");

        using tx = db.transaction();
        const {count} = db.findUnique(
            db.query
                .selectFrom("conversation")
                .select(eb => eb.fn.countAll<number>().as("count"))
                .where("characterId", "=", characterId)
        );
        const {id} = db.run(
            db.query
                .insertInto("conversation")
                .values({
                    characterId,
                    name: `Conversation ${count + 1}`,
                    prompt,
                    temperature: profile?.temperature ?? null,
                    samplingParams: profile?.samplingParams ?? null
                })
                .returning("id")
        );
        let parentId: string | null = null;
        if (firstMessage.trim() !== "") {
            parentId = db.run(
                db.query
                    .insertInto("message")
                    .values({
                        conversationId: id,
                        role: "assistant",
                        content: firstMessage.trim(),
                        completedAt: dbNow
                    })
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
            <ScrollArea>
                <Stack spacing={2} style={{p: 2}}>
                    {active.error && (
                        <Alert severity="error" testId="active-model-error">
                            <Typography color="error.main" style={{flexGrow: 1}}>
                                {active.error}
                            </Typography>
                            <Button variant="text" color="error" onClick={retry}>
                                Retry
                            </Button>
                        </Alert>
                    )}
                    <TextField
                        label="System prompt"
                        helperText={profile ? `From the ${profile.name} profile.` : "No model profile matched."}
                        multiline
                        minRows={2}
                        maxRows={8}
                        fullWidth
                        testId="system-prompt"
                        {...form.field("systemPrompt")}
                    />
                    <TextField
                        label="Character prompt"
                        multiline
                        minRows={2}
                        maxRows={8}
                        fullWidth
                        testId="character-prompt"
                        {...form.field("characterPrompt")}
                    />
                    <TextField
                        label="First message"
                        helperText="Opens the conversation as the character. Leave empty to speak first."
                        multiline
                        minRows={2}
                        maxRows={6}
                        fullWidth
                        testId="first-message"
                        {...form.field("firstMessage")}
                    />
                    {form.submitError && <Alert severity="error">{form.submitError.message}</Alert>}
                </Stack>
            </ScrollArea>
            <Divider />
            <Composer
                onSend={message => void form.submit({message})}
                disabled={llm.generation !== undefined || form.submitting}
                placeholder="Write the first message"
            />
        </>
    );
};
