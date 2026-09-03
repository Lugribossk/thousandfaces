import {sql} from "kysely";
import {Suspense, use, useState} from "react";
import {useLocation, useParams} from "wouter";

import {useDb} from "../db/DatabaseProvider.ts";
import {useLlm} from "../llm/LlmProvider.ts";
import {matchModelProfile} from "../llm/modelProfiles.ts";
import {Alert} from "../ui/Alert.tsx";
import {Box} from "../ui/Box.tsx";
import {Button} from "../ui/Button.tsx";
import {Divider} from "../ui/Divider.tsx";
import {IconButton} from "../ui/IconButton.tsx";
import {LoadingIndicator} from "../ui/LoadingIndicator.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {Stack} from "../ui/Stack.tsx";
import {TextField} from "../ui/TextField.tsx";
import {Typography} from "../ui/Typography.tsx";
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
            </Stack>
            <Divider />
            {/* Only the form waits for the model, so the header stays put while it loads. Errors go to the app's boundary. */}
            <Suspense fallback={<LoadingIndicator />}>
                <NewConversationForm characterId={characterId} />
            </Suspense>
        </Box>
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
    const profile = active.modelId === undefined ? undefined : matchModelProfile(profiles, active.modelId);

    const [systemPrompt, setSystemPrompt] = useState(profile?.prompt ?? "");
    const [characterPrompt, setCharacterPrompt] = useState(character.prompt);
    const [firstMessage, setFirstMessage] = useState(character.firstMessage);

    const start = (content: string) => {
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
                        completedAt: sql<string>`datetime('subsec')`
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
                    completedAt: sql<string>`datetime('subsec')`
                })
                .returning("id")
        );
        tx.commit();

        void llm.reply(userMessageId);
        navigate(`/conversations/${id}`, {replace: true});
    };

    return (
        <>
            <ScrollArea>
                <Stack spacing={2} style={{p: 2}}>
                    {active.error !== undefined && (
                        <Alert severity="error" testId="active-model-error">
                            <Typography color="error.main" style={{flexGrow: 1}}>
                                {active.error}
                            </Typography>
                            <Button variant="text" color="error" onClick={retry}>
                                Retry
                            </Button>
                        </Alert>
                    )}
                    {active.error === undefined && (
                        <Typography variant="caption" testId="active-model">
                            {`${active.connection.name} · ${active.modelId} · ${profile?.name ?? "No profile"}`}
                        </Typography>
                    )}
                    <TextField
                        label="System prompt"
                        helperText={
                            profile === undefined ? "No model profile matched." : `From the ${profile.name} profile.`
                        }
                        value={systemPrompt}
                        onChange={setSystemPrompt}
                        multiline
                        minRows={2}
                        maxRows={8}
                        fullWidth
                        testId="system-prompt"
                    />
                    <TextField
                        label="Character prompt"
                        value={characterPrompt}
                        onChange={setCharacterPrompt}
                        multiline
                        minRows={2}
                        maxRows={8}
                        fullWidth
                        testId="character-prompt"
                    />
                    <TextField
                        label="First message"
                        helperText="Opens the conversation as the character. Leave empty to speak first."
                        value={firstMessage}
                        onChange={setFirstMessage}
                        multiline
                        minRows={2}
                        maxRows={6}
                        fullWidth
                        testId="first-message"
                    />
                </Stack>
            </ScrollArea>
            <Divider />
            <Composer onSend={start} disabled={llm.generation !== undefined} placeholder="Write the first message" />
        </>
    );
};
