import {Button, DialogActions, DialogContent, Stack, Tooltip, Typography} from "@mui/material";
import {Suspense} from "react";

import {useDb} from "../../db/useDb.ts";
import {useActiveModel} from "../../llm/useActiveModel.ts";
import {matchModelProfile} from "../../prompt/modelProfiles.ts";
import {defaultSnippetIds, snippetTexts} from "../../prompt/snippets.ts";
import {composeReminder, composeStartPrompt} from "../../prompt/startPrompt.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {RefreshCwIcon} from "../../ui/icons/Icons.tsx";

/** What steers the conversation and was frozen when it started. */
type Steering = {
    prompt: string;
    immersionPrompt: string;
    reminderPrompt: string;
    temperature: number | null;
    /** JSON object of extra sampling parameters, as stored. */
    samplingParams: string | null;
};

type EditPromptDialogProps = {
    conversation: {id: string; characterId: string; personaId: string | null} & Steering;
    onClose: () => void;
};

/**
 * Edits the conversation's frozen prompts, which steer every reply from then on. Everything frozen can also be rebuilt
 * the way a new conversation's is, from the character, the persona, the active model's profile and the default
 * snippets as they are now, which drops any tweaks made when the conversation was started. The sampling settings are
 * only shown, since the profile is where they are edited.
 */
export const EditPromptDialog = ({conversation, onClose}: EditPromptDialogProps) => {
    const db = useDb();
    const form = useForm<Steering>({
        initialValues: {
            prompt: conversation.prompt,
            immersionPrompt: conversation.immersionPrompt,
            reminderPrompt: conversation.reminderPrompt,
            temperature: conversation.temperature,
            samplingParams: conversation.samplingParams
        },
        onSubmit: values => {
            db.run(
                db.query
                    .updateTable("conversation")
                    .set({
                        prompt: values.prompt.trim(),
                        immersionPrompt: values.immersionPrompt.trim(),
                        reminderPrompt: values.reminderPrompt.trim(),
                        temperature: values.temperature,
                        samplingParams: values.samplingParams
                    })
                    .where("id", "=", conversation.id)
            );
            onClose();
        }
    });
    const {temperature, samplingParams} = form.values;

    return (
        <DialogWithClose title="Edit prompt" onClose={onClose} fullWidth maxWidth="md" testId="edit-prompt-dialog">
            <DialogContent>
                <Stack spacing={2}>
                    <TextField
                        {...form.field("prompt")}
                        label="Prompt"
                        helperText="The system prompt as it was put together when the conversation started."
                        multiline
                        minRows={8}
                        maxRows={20}
                        autoFocus
                        fullWidth
                        testId="conversation-prompt"
                    />
                    <TextField
                        {...form.field("immersionPrompt")}
                        label="Immersion prompt"
                        helperText="Keeps the model in the fiction. Sent last."
                        multiline
                        minRows={2}
                        maxRows={8}
                        fullWidth
                        testId="conversation-immersion-prompt"
                    />
                    <TextField
                        {...form.field("reminderPrompt")}
                        label="Reminder"
                        helperText="Goes under the newest message of every reply, the last thing the model reads. Leave empty for none."
                        multiline
                        minRows={1}
                        maxRows={6}
                        fullWidth
                        testId="conversation-reminder-prompt"
                    />
                    <Typography variant="caption" color="text.secondary" data-testid="conversation-sampling">
                        {`Temperature: ${temperature ?? "provider default"} · Sampling parameters: ${samplingParams ?? "none"}`}
                    </Typography>
                </Stack>
            </DialogContent>
            <DialogActions>
                {/* Waits for the active model like the new conversation page does, since the profile depends on it. */}
                <Suspense
                    fallback={
                        <Button variant="text" startIcon={<RefreshCwIcon />} loading sx={{mr: "auto"}}>
                            Rebuild
                        </Button>
                    }
                >
                    <RebuildButton
                        characterId={conversation.characterId}
                        personaId={conversation.personaId}
                        disabled={form.submitting}
                        onRebuild={prompts => form.setValues(prompts)}
                    />
                </Suspense>
                <Button onClick={onClose}>Cancel</Button>
                <Button variant="contained" {...form.submitButton} data-testid="save-prompt">
                    Save
                </Button>
            </DialogActions>
        </DialogWithClose>
    );
};

/** Fills the fields from the current character, persona and model profile, for review before saving. */
const RebuildButton = ({
    characterId,
    personaId,
    disabled,
    onRebuild
}: {
    characterId: string;
    personaId: string | null;
    disabled: boolean;
    onRebuild: (steering: Steering) => void;
}) => {
    const db = useDb("character", "modelProfile", "persona", "promptSnippet");
    const active = useActiveModel();
    const profiles = db.findAll(db.query.selectFrom("modelProfile").selectAll());
    const profile = active.modelNames ? matchModelProfile(profiles, active.modelNames) : undefined;

    const rebuild = () => {
        const character = db.findUnique(
            db.query.selectFrom("character").select(["prompt", "scenario", "examples"]).where("id", "=", characterId)
        );
        // A deleted persona contributes nothing, as its name already falls back to User.
        const persona =
            personaId === null
                ? undefined
                : db.findOne(db.query.selectFrom("persona").select("description").where("id", "=", personaId));
        const snippets = db.findAll(db.query.selectFrom("promptSnippet").selectAll());
        const texts = snippetTexts(snippets, defaultSnippetIds(snippets));
        onRebuild({
            prompt: composeStartPrompt({
                systemPrompt: profile?.roleplayPrompt ?? "",
                snippets: texts.system,
                characterPrompt: character.prompt,
                persona: persona?.description ?? "",
                scenario: character.scenario,
                examples: character.examples
            }),
            immersionPrompt: profile?.immersionPrompt ?? "",
            reminderPrompt: composeReminder(texts.end),
            temperature: profile?.temperature ?? null,
            samplingParams: profile?.samplingParams ?? null
        });
    };

    return (
        <Tooltip
            title={`Put the prompts and sampling settings together again from the character, the persona and the ${profile ? `${profile.name} profile` : "active model"} as they are now. Changes made when the conversation started are lost.`}
        >
            <Button
                variant="text"
                startIcon={<RefreshCwIcon />}
                onClick={rebuild}
                disabled={disabled}
                sx={{mr: "auto"}}
                data-testid="rebuild-prompt"
            >
                Rebuild
            </Button>
        </Tooltip>
    );
};
