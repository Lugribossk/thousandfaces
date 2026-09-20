import {Button, DialogActions, DialogContent, Stack, Tooltip, Typography} from "@mui/material";
import React, {Suspense} from "react";
import {useTranslation} from "react-i18next";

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
    thinkingPrefill: string;
    temperature: number | null;
    /** JSON object of extra sampling parameters, as stored. */
    samplingParams: string | null;
};

/**
 * Edits the conversation's frozen prompts, which steer every reply from then on. Everything frozen can also be rebuilt
 * the way a new conversation's is, from the character, the persona, the active model's profile and the default
 * snippets as they are now, which drops any tweaks made when the conversation was started. The sampling settings are
 * only shown, since the profile is where they are edited.
 */
export const EditPromptDialog: React.FunctionComponent<{
    conversation: {id: string; characterId: string; personaId: string | null; language: string} & Steering;
    onClose: () => void;
}> = ({conversation, onClose}) => {
    const db = useDb();
    const {t} = useTranslation();
    const form = useForm<Steering>({
        initialValues: {
            prompt: conversation.prompt,
            immersionPrompt: conversation.immersionPrompt,
            reminderPrompt: conversation.reminderPrompt,
            thinkingPrefill: conversation.thinkingPrefill,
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
                        thinkingPrefill: values.thinkingPrefill.trim(),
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
        <DialogWithClose
            title={t("conversation.editPrompt.title")}
            onClose={onClose}
            fullWidth
            maxWidth="md"
            testId="edit-prompt-dialog"
        >
            <DialogContent>
                <Stack spacing={2}>
                    <TextField
                        {...form.field("prompt")}
                        label={t("conversation.editPrompt.prompt")}
                        helperText={t("conversation.editPrompt.promptHelp")}
                        multiline
                        minRows={8}
                        maxRows={20}
                        autoFocus
                        fullWidth
                        testId="conversation-prompt"
                    />
                    <TextField
                        {...form.field("immersionPrompt")}
                        label={t("conversation.prompts.immersion")}
                        helperText={t("conversation.editPrompt.immersionHelp")}
                        multiline
                        minRows={2}
                        maxRows={8}
                        fullWidth
                        testId="conversation-immersion-prompt"
                    />
                    <TextField
                        {...form.field("reminderPrompt")}
                        label={t("conversation.editPrompt.reminder")}
                        helperText={t("conversation.editPrompt.reminderHelp")}
                        multiline
                        minRows={1}
                        maxRows={6}
                        fullWidth
                        testId="conversation-reminder-prompt"
                    />
                    <TextField
                        {...form.field("thinkingPrefill")}
                        label={t("conversation.prompts.thinkingPrefill")}
                        helperText={t("conversation.editPrompt.thinkingPrefillHelp")}
                        multiline
                        minRows={1}
                        maxRows={4}
                        fullWidth
                        testId="conversation-thinking-prefill"
                    />
                    <Typography variant="caption" data-testid="conversation-sampling">
                        {t("conversation.editPrompt.sampling", {
                            temperature: temperature ?? t("conversation.editPrompt.providerDefault"),
                            params: samplingParams ?? t("conversation.editPrompt.none")
                        })}
                    </Typography>
                </Stack>
            </DialogContent>
            <DialogActions>
                {/* Waits for the active model like the new conversation page does, since the profile depends on it. */}
                <Suspense
                    fallback={
                        <Button variant="text" startIcon={<RefreshCwIcon />} loading sx={{mr: "auto"}}>
                            {t("conversation.editPrompt.rebuild")}
                        </Button>
                    }
                >
                    <RebuildButton
                        characterId={conversation.characterId}
                        language={conversation.language}
                        personaId={conversation.personaId}
                        disabled={form.submitting}
                        onRebuild={prompts => form.setValues(prompts)}
                    />
                </Suspense>
                <Button onClick={onClose}>{t("common.cancel")}</Button>
                <Button variant="contained" {...form.submitButton} data-testid="save-prompt">
                    {t("common.save")}
                </Button>
            </DialogActions>
        </DialogWithClose>
    );
};

/** Fills the fields from the current character, persona and model profile, for review before saving. */
const RebuildButton: React.FunctionComponent<{
    characterId: string;
    personaId: string | null;
    language: string;
    disabled: boolean;
    onRebuild: (steering: Steering) => void;
}> = ({characterId, personaId, language, disabled, onRebuild}) => {
    const db = useDb("character", "modelProfile", "persona", "promptSnippet");
    const active = useActiveModel();
    const {t} = useTranslation();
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
                language,
                snippets: texts.system,
                characterPrompt: character.prompt,
                persona: persona?.description ?? "",
                scenario: character.scenario,
                examples: character.examples
            }),
            immersionPrompt: profile?.immersionPrompt ?? "",
            reminderPrompt: composeReminder(texts.end),
            thinkingPrefill: profile?.thinkingPrefill ?? "",
            temperature: profile?.temperature ?? null,
            samplingParams: profile?.samplingParams ?? null
        });
    };

    return (
        <Tooltip
            title={t("conversation.editPrompt.rebuildHint", {
                source: profile
                    ? t("conversation.editPrompt.profileSource", {name: profile.name})
                    : t("conversation.editPrompt.activeModelSource")
            })}
        >
            <Button
                variant="text"
                startIcon={<RefreshCwIcon />}
                onClick={rebuild}
                disabled={disabled}
                sx={{mr: "auto"}}
                data-testid="rebuild-prompt"
            >
                {t("conversation.editPrompt.rebuild")}
            </Button>
        </Tooltip>
    );
};
