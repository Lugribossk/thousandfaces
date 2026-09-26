import {Alert, Button, CircularProgress, DialogActions, DialogContent, Stack, Typography} from "@mui/material";
import React, {Suspense, useEffect, useEffectEvent, useRef, useState} from "react";
import {useTranslation} from "react-i18next";

import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {fallbackContextWindow} from "../../prompt/contextBudget.ts";
import {recapConversation} from "../../prompt/summaries.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {SparklesIcon} from "../../ui/icons/Icons.tsx";
import {useRequestSignal} from "../../ui/useRequestSignal.ts";

import {useNextPrompt, useNextPromptSource} from "./useNextPrompt.ts";

type Props = {
    conversationId: string;
    onClose: () => void;
};

/**
 * Has the model write a short account of the conversation as it stands and saves it as a memory on the newest message,
 * for when the user considers the conversation over. The account is written as soon as the dialog opens, and the user
 * reads and fixes it before saving.
 */
export const RememberConversationDialog: React.FunctionComponent<Props> = props => {
    const {t} = useTranslation();
    return (
        <DialogWithClose
            title={t("conversation.remember.title")}
            onClose={props.onClose}
            fullWidth
            maxWidth="md"
            disableBackdropClose
            testId="remember-dialog"
        >
            {/* The context size and the measured ratio come with the model; errors leave the fallbacks in place. */}
            <Suspense fallback={<CircularProgress sx={{m: "auto", my: 4}} />}>
                <RememberContent {...props} />
            </Suspense>
        </DialogWithClose>
    );
};

const RememberContent: React.FunctionComponent<Props> = ({conversationId, onClose}) => {
    const prompt = useNextPromptSource(conversationId);
    const {
        conversation,
        names,
        path,
        inputs: {summary}
    } = prompt;
    const db = useDb("memory");
    const llm = useLlm();
    const {t} = useTranslation();
    const {charsPerToken, contextWindow} = useNextPrompt(prompt);
    const [draft, setDraft] = useState("");
    // The first recap starts as the dialog opens.
    const [running, setRunning] = useState(true);
    const [error, setError] = useState<string | undefined>(undefined);
    const request = useRequestSignal();
    const latest = useRef<AbortSignal | undefined>(undefined);

    const leaf = path.at(-1);
    const anchorIndex = summary ? path.findIndex(message => message.id === summary.anchorMessageId) : -1;

    const recap = async (again: boolean) => {
        const signal = request.start();
        latest.current = signal;
        try {
            setDraft(
                await recapConversation(llm, {
                    messages: path.slice(anchorIndex + 1),
                    names,
                    language: conversation.language,
                    summary: anchorIndex === -1 ? undefined : summary!.content,
                    again,
                    contextWindow: contextWindow ?? fallbackContextWindow,
                    charsPerToken,
                    onPartial: setDraft,
                    signal
                })
            );
        } catch (failure) {
            if (!signal.aborted) {
                setError(errorMessage(failure));
            }
        } finally {
            // Otherwise a newer request is still running, like the one of the second mount in development.
            if (latest.current === signal) {
                setRunning(false);
            }
        }
    };

    const recapOnOpen = useEffectEvent(() => void recap(false));
    useEffect(() => {
        // Starts a request to the model; its state only changes once the model answers.
        // oxlint-disable-next-line react/set-state-in-effect
        recapOnOpen();
    }, []);

    const recapAgain = () => {
        setRunning(true);
        setError(undefined);
        setDraft("");
        void recap(true);
    };

    const save = () => {
        const content = draft.trim();
        if (content === "" || !leaf) {
            return;
        }
        db.run(
            db.query
                .insertInto("memory")
                .values({characterId: conversation.characterId, sourceMessageId: leaf.id, content})
        );
        onClose();
    };

    return (
        <>
            <DialogContent>
                <Stack spacing={1}>
                    <Typography color="text.secondary">
                        {t("conversation.remember.intro", {name: names.char})}
                    </Typography>
                    <TextField
                        value={draft}
                        onChange={setDraft}
                        placeholder={t("conversation.remember.draftPlaceholder")}
                        multiline
                        minRows={4}
                        maxRows={16}
                        fullWidth
                        disabled={running}
                        testId="recap-draft"
                    />
                    {error && (
                        <Alert severity="error" onClose={() => setError(undefined)} data-testid="recap-error">
                            {error}
                        </Alert>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button
                    variant="text"
                    startIcon={<SparklesIcon />}
                    onClick={recapAgain}
                    loading={running}
                    sx={{mr: "auto"}}
                    data-testid="recap-again"
                >
                    {t("conversation.remember.again")}
                </Button>
                {running && (
                    <Button onClick={request.abort} data-testid="stop-recap">
                        {t("common.stop")}
                    </Button>
                )}
                {!running && <Button onClick={onClose}>{t("common.cancel")}</Button>}
                <Button
                    variant="contained"
                    onClick={save}
                    disabled={running || draft.trim() === ""}
                    data-testid="save-recap"
                >
                    {t("common.save")}
                </Button>
            </DialogActions>
        </>
    );
};
