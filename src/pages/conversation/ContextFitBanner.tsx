import {Alert, Button} from "@mui/material";

import {formatTokens} from "../../llm/textTokens.ts";

import {type NextPromptSource, useNextPrompt} from "./useNextPrompt.ts";

/**
 * Says so above the composer when the next prompt is about to outgrow the model's context, and when it has: sending
 * then fails until older messages are summarized. Nothing shows while there is room.
 */
export const ContextFitBanner = ({prompt, onSummarize}: {prompt: NextPromptSource; onSummarize: () => void}) => {
    const {size, fit, contextWindow} = useNextPrompt(prompt);
    if (!fit || contextWindow === undefined || fit.state === "fits") {
        return null;
    }
    return (
        <Alert
            severity={fit.state === "over" ? "error" : "warning"}
            square
            action={
                <Button color="inherit" size="small" onClick={onSummarize} data-testid="banner-summarize">
                    Summarize
                </Button>
            }
            data-testid="context-fit-banner"
        >
            {fit.state === "over"
                ? `The conversation no longer fits the model's context, about ${formatTokens(size.total)} of ${formatTokens(contextWindow)} tokens. Summarize older messages to go on.`
                : `The conversation is close to filling the model's context, about ${formatTokens(size.total)} of ${formatTokens(contextWindow)} tokens. Summarize older messages before it stops fitting.`}
        </Alert>
    );
};
