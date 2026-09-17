import {Alert, Button, DialogActions, DialogContent, Stack} from "@mui/material";
import type {Selectable} from "kysely";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";

import {errorMessage} from "../../data/errors.ts";
import type {Message} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {useLlm} from "../../llm/useLlm.ts";
import type {MacroNames} from "../../prompt/macros.ts";
import {suggestConversationName} from "../../prompt/suggestions.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {SparklesIcon} from "../../ui/icons/Icons.tsx";
import {useRequestSignal} from "../../ui/useRequestSignal.ts";

export const RenameConversationDialog: React.FunctionComponent<{
    conversationId: string;
    name: string;
    language: string;
    /** Who speaks in the transcript the suggested name is based on. */
    names: MacroNames;
    /** The active branch, which the suggested name is based on. */
    messages: Selectable<Message>[];
    onClose: () => void;
}> = ({conversationId, name, language, names, messages, onClose}) => {
    const db = useDb();
    const llm = useLlm();
    const [suggesting, setSuggesting] = useState(false);
    const [suggestError, setSuggestError] = useState<string | undefined>(undefined);
    const {t} = useTranslation();
    const request = useRequestSignal();
    const form = useForm({
        initialValues: {name},
        validate: {name: value => value.trim() === "" && t("conversation.nameEmpty")},
        onSubmit: values => {
            db.run(
                db.query.updateTable("conversation").set({name: values.name.trim()}).where("id", "=", conversationId)
            );
            onClose();
        }
    });

    const suggest = async () => {
        const signal = request.start();
        setSuggesting(true);
        setSuggestError(undefined);
        try {
            form.setValues({name: await suggestConversationName(llm, messages, names, language, signal)});
        } catch (error) {
            if (!signal.aborted) {
                setSuggestError(errorMessage(error));
            }
        } finally {
            setSuggesting(false);
        }
    };

    return (
        <DialogWithClose title={t("conversation.rename.title")} onClose={onClose} testId="rename-conversation-dialog">
            <DialogContent>
                <Stack spacing={1}>
                    <TextField
                        {...form.field("name")}
                        label={t("common.name")}
                        autoFocus
                        fullWidth
                        testId="conversation-name"
                    />
                    {suggestError && (
                        <Alert severity="error" onClose={() => setSuggestError(undefined)} data-testid="suggest-error">
                            {suggestError}
                        </Alert>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button
                    variant="text"
                    startIcon={<SparklesIcon />}
                    onClick={() => void suggest()}
                    loading={suggesting}
                    disabled={form.submitting}
                    sx={{mr: "auto"}}
                    data-testid="suggest-conversation-name"
                >
                    {t("common.suggest")}
                </Button>
                <Button onClick={onClose}>{t("common.cancel")}</Button>
                <Button variant="contained" {...form.submitButton} data-testid="save-conversation-name">
                    {t("common.save")}
                </Button>
            </DialogActions>
        </DialogWithClose>
    );
};
