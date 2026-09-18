import {Alert, Button, Card, CardActions, CardContent, Divider} from "@mui/material";
import React, {type ReactNode, useState} from "react";
import {useTranslation} from "react-i18next";

import {errorMessage} from "../data/errors.ts";
import {CardHeader} from "../ui/CardHeader.tsx";
import {TextField} from "../ui/form/TextField.tsx";

import {useRequestSignal} from "./useRequestSignal.ts";

/**
 * A suggestion from the model, with a line of instruction at the bottom to have it changed, and a button to take it. What
 * the suggestion is made of is up to the caller.
 */
export const SuggestionCard: React.FunctionComponent<{
    title: string;
    /** The suggestion's parts, typically CardSections with Dividers between them. */
    children: ReactNode;
    changePlaceholder: string;
    /**
     * Asks the model for a changed suggestion; the caller swaps it in. Rejecting shows the error on the card. The signal
     * fires when the card goes away.
     */
    onRevise: (instruction: string, signal: AbortSignal) => Promise<void>;
    onUse: () => void;
    testId: string;
}> = ({title, children, changePlaceholder, onRevise, onUse, testId}) => {
    const [instruction, setInstruction] = useState("");
    const [revising, setRevising] = useState(false);
    const [reviseError, setReviseError] = useState<string | undefined>(undefined);
    const {t} = useTranslation();
    const request = useRequestSignal();

    const revise = async () => {
        if (instruction.trim() === "") {
            return;
        }
        const signal = request.start();
        setRevising(true);
        setReviseError(undefined);
        try {
            await onRevise(instruction, signal);
            setInstruction("");
        } catch (error) {
            if (!signal.aborted) {
                setReviseError(errorMessage(error));
            }
        } finally {
            setRevising(false);
        }
    };

    return (
        <Card data-testid={testId}>
            <CardHeader
                title={title}
                action={
                    <Button variant="contained" onClick={onUse} disabled={revising} data-testid="use-suggestion">
                        {t("suggestion.useThis")}
                    </Button>
                }
            />
            {children}
            {reviseError && (
                <CardContent>
                    <Alert severity="error" onClose={() => setReviseError(undefined)}>
                        {reviseError}
                    </Alert>
                </CardContent>
            )}
            <Divider />
            <CardActions sx={{pt: 2}}>
                <TextField
                    placeholder={changePlaceholder}
                    value={instruction}
                    onChange={setInstruction}
                    onSubmit={() => void revise()}
                    disabled={revising}
                    sx={{flexGrow: 1}}
                    testId="change-instruction"
                />
                <Button
                    variant="outlined"
                    onClick={() => void revise()}
                    loading={revising}
                    disabled={instruction.trim() === ""}
                    data-testid="change-suggestion"
                >
                    {t("suggestion.change")}
                </Button>
            </CardActions>
        </Card>
    );
};
