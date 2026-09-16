import {Alert, Button, CircularProgress, DialogActions, DialogContent, Stack, Typography} from "@mui/material";
import {Suspense, useEffect, useRef, useState} from "react";
import {useTranslation} from "react-i18next";

import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {fallbackContextWindow} from "../../prompt/contextBudget.ts";
import {splitForSummary, summarizeMessages} from "../../prompt/summaries.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {SparklesIcon, Trash2Icon} from "../../ui/icons/Icons.tsx";

import {type NextPromptSource, useNextPrompt} from "./useNextPrompt.ts";

type Props = {
    /** The next prompt, of whose branch the older part is summarized. */
    prompt: NextPromptSource;
    onClose: () => void;
};

/**
 * Folds the older messages of the branch into a summary that stands in for them in the prompt. The model writes it,
 * the user reads and fixes it before it is saved, since a wrong summary is the one thing a rolling summary cannot
 * recover from. The current summary, if any, is edited here too.
 */
export const SummarizeDialog = (props: Props) => {
    const [dirty, setDirty] = useState(false);
    const {t} = useTranslation();
    return (
        <DialogWithClose
            title={t("conversation.summarize.title")}
            onClose={props.onClose}
            fullWidth
            maxWidth="md"
            disableBackdropClose={dirty}
            testId="summarize-dialog"
        >
            {/* The context size and the measured ratio come with the model; errors leave the fallbacks in place. */}
            <Suspense fallback={<CircularProgress sx={{m: "auto", my: 4}} />}>
                <SummarizeContent {...props} onDirty={() => setDirty(true)} />
            </Suspense>
        </DialogWithClose>
    );
};

const SummarizeContent = ({prompt, onClose, onDirty}: Props & {onDirty: () => void}) => {
    const {
        conversation,
        names,
        path,
        inputs: {summary}
    } = prompt;
    const db = useDb("summary");
    const llm = useLlm();
    const {t} = useTranslation();
    const {charsPerToken, contextWindow} = useNextPrompt(prompt);
    const [draft, setDraft] = useState<string | undefined>(undefined);
    const [running, setRunning] = useState(false);
    const [error, setError] = useState<string | undefined>(undefined);
    const abort = useRef<AbortController | undefined>(undefined);
    useEffect(() => () => abort.current?.abort(), []);

    const contextSize = contextWindow ?? fallbackContextWindow;
    const {toSummarize, kept} = splitForSummary(path, summary?.anchorMessageId, contextSize, charsPerToken);
    const anchor = toSummarize.at(-1);

    const summarize = async () => {
        abort.current = new AbortController();
        setRunning(true);
        setError(undefined);
        setDraft("");
        onDirty();
        try {
            const text = await summarizeMessages(llm, {
                messages: toSummarize,
                names,
                language: conversation.language,
                previousSummary: summary?.content,
                contextWindow: contextSize,
                charsPerToken,
                onPartial: setDraft,
                signal: abort.current.signal
            });
            setDraft(text);
        } catch (failure) {
            if (!abort.current.signal.aborted) {
                setError(errorMessage(failure));
            }
        } finally {
            setRunning(false);
        }
    };

    const save = () => {
        const content = draft?.trim() ?? "";
        if (content === "" || !anchor) {
            return;
        }
        db.run(
            db.query
                .insertInto("summary")
                .values({conversationId: conversation.id, anchorMessageId: anchor.id, content})
        );
        onClose();
    };

    const updateCurrent = (content: string) =>
        db.run(db.query.updateTable("summary").set({content}).where("id", "=", summary!.id));
    const removeCurrent = () => db.run(db.query.deleteFrom("summary").where("id", "=", summary!.id));

    let plan: string;
    if (toSummarize.length === 0) {
        plan = summary ? t("conversation.summarize.nothingNew") : t("conversation.summarize.nothingYet");
    } else {
        plan = t("conversation.summarize.plan", {
            older: t("conversation.summarize.olderMessages", {count: toSummarize.length}),
            andCurrent: summary ? t("conversation.summarize.andCurrent") : "",
            kept: t("conversations.messageCount", {count: kept.length})
        });
    }

    return (
        <>
            <DialogContent>
                <Stack spacing={3}>
                    {summary && draft === undefined && (
                        <Stack spacing={1}>
                            <Typography variant="caption" color="text.secondary">
                                {t("conversation.summarize.current")}
                            </Typography>
                            <TextField
                                value={summary.content}
                                onChange={updateCurrent}
                                multiline
                                minRows={3}
                                maxRows={16}
                                fullWidth
                                testId="current-summary"
                            />
                            <Button
                                variant="text"
                                size="small"
                                startIcon={<Trash2Icon />}
                                onClick={removeCurrent}
                                sx={{alignSelf: "flex-start"}}
                                data-testid="remove-summary"
                            >
                                {t("conversation.summarize.removeCurrent")}
                            </Button>
                        </Stack>
                    )}
                    <Stack spacing={1}>
                        <Typography color="text.secondary">{plan}</Typography>
                        {draft !== undefined && (
                            <TextField
                                value={draft}
                                onChange={setDraft}
                                placeholder={t("conversation.summarize.draftPlaceholder")}
                                multiline
                                minRows={6}
                                maxRows={20}
                                fullWidth
                                disabled={running}
                                testId="summary-draft"
                            />
                        )}
                        {draft !== undefined && !running && (
                            <Typography variant="caption" color="text.secondary">
                                {t("conversation.summarize.reviewHint")}
                            </Typography>
                        )}
                        {error && (
                            <Alert severity="error" onClose={() => setError(undefined)} data-testid="summarize-error">
                                {error}
                            </Alert>
                        )}
                    </Stack>
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button
                    variant={draft === undefined ? "contained" : "text"}
                    startIcon={<SparklesIcon />}
                    onClick={() => void summarize()}
                    loading={running}
                    disabled={toSummarize.length === 0}
                    sx={{mr: "auto"}}
                    data-testid="run-summarize"
                >
                    {draft === undefined ? t("conversation.context.summarize") : t("conversation.summarize.again")}
                </Button>
                {running && (
                    <Button onClick={() => abort.current?.abort()} data-testid="stop-summarize">
                        {t("common.stop")}
                    </Button>
                )}
                {!running && <Button onClick={onClose}>{t("common.cancel")}</Button>}
                <Button
                    variant="contained"
                    onClick={save}
                    disabled={running || (draft?.trim() ?? "") === ""}
                    data-testid="save-summary"
                >
                    {t("common.save")}
                </Button>
            </DialogActions>
        </>
    );
};
