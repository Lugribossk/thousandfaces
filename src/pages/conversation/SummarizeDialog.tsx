import {Alert, Button, CircularProgress, DialogActions, DialogContent, Stack, Typography} from "@mui/material";
import {Suspense, useEffect, useRef, useState} from "react";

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
    return (
        <DialogWithClose
            title="Summarize older messages"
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
        plan = summary
            ? "Nothing new to summarize: the newest messages stay as they are, and the current summary covers the rest."
            : "Nothing to summarize yet: the conversation is short enough to send in full.";
    } else {
        plan =
            `Folds ${toSummarize.length} older ${toSummarize.length === 1 ? "message" : "messages"}` +
            `${summary ? " and the current summary" : ""} into a new summary, and keeps the newest ${kept.length} ` +
            `${kept.length === 1 ? "message" : "messages"} as they are. The messages stay here; only the model reads ` +
            "the summary instead.";
    }

    return (
        <>
            <DialogContent>
                <Stack spacing={3}>
                    {summary && draft === undefined && (
                        <Stack spacing={1}>
                            <Typography variant="caption" color="text.secondary">
                                Current summary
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
                                Remove, and send the messages in full again
                            </Button>
                        </Stack>
                    )}
                    <Stack spacing={1}>
                        <Typography color="text.secondary">{plan}</Typography>
                        {draft !== undefined && (
                            <TextField
                                value={draft}
                                onChange={setDraft}
                                placeholder="The summary appears here as it is written"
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
                                Read it over and fix what the model got wrong before saving.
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
                    {draft === undefined ? "Summarize" : "Again"}
                </Button>
                {running && (
                    <Button onClick={() => abort.current?.abort()} data-testid="stop-summarize">
                        Stop
                    </Button>
                )}
                {!running && <Button onClick={onClose}>Cancel</Button>}
                <Button
                    variant="contained"
                    onClick={save}
                    disabled={running || (draft?.trim() ?? "") === ""}
                    data-testid="save-summary"
                >
                    Save
                </Button>
            </DialogActions>
        </>
    );
};
