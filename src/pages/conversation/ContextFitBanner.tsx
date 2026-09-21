import {Alert, Button} from "@mui/material";
import React from "react";
import {useTranslation} from "react-i18next";

import {formatTokens} from "../../llm/textTokens.ts";

import {useNextPrompt, useNextPromptSource} from "./useNextPrompt.ts";

/**
 * Says so above the composer when the next prompt is about to outgrow the model's context, and when it has: sending
 * then fails until older messages are summarized. Nothing shows while there is room.
 */
export const ContextFitBanner: React.FunctionComponent<{conversationId: string; onSummarize: () => void}> = ({
    conversationId,
    onSummarize
}) => {
    const {size, fit, contextWindow} = useNextPrompt(useNextPromptSource(conversationId));
    const {t} = useTranslation();
    if (!fit || contextWindow === undefined || fit.state === "fits") {
        return null;
    }
    const tokens = {used: formatTokens(size.total), total: formatTokens(contextWindow)};
    return (
        <Alert
            severity={fit.state === "over" ? "error" : "warning"}
            square
            action={
                <Button color="inherit" size="small" onClick={onSummarize} data-testid="banner-summarize">
                    {t("conversation.context.summarize")}
                </Button>
            }
            data-testid="context-fit-banner"
        >
            {fit.state === "over" ? t("conversation.context.over", tokens) : t("conversation.context.near", tokens)}
        </Alert>
    );
};
