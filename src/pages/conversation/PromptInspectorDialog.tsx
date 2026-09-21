import {CircularProgress, DialogContent, Divider, Stack, Typography} from "@mui/material";
import React, {Suspense} from "react";
import {useTranslation} from "react-i18next";

import {formatTokens} from "../../llm/textTokens.ts";
import type {PromptMessage} from "../../prompt/assembleContext.ts";
import {estimateMessageTokens} from "../../prompt/contextBudget.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";

import {useNextPrompt, useNextPromptSource} from "./useNextPrompt.ts";

/** A section caption with what the part costs, left and right. */
const PartCaption: React.FunctionComponent<{label: string; tokens: number}> = ({label, tokens}) => (
    <Stack direction="row" spacing={1} sx={{alignItems: "center"}}>
        <Typography variant="caption" sx={{flexGrow: 1}}>
            {label}
        </Typography>
        <Typography variant="caption">{`~${formatTokens(tokens)}`}</Typography>
    </Stack>
);

/** The part's text as the model reads it, which is user content, so selectable but never rendered as HTML. */
const PartText: React.FunctionComponent<{text: string}> = ({text}) => (
    <Typography variant="body2" component="div" sx={{whiteSpace: "pre-wrap", userSelect: "text"}}>
        {text}
    </Typography>
);

const InspectorContent: React.FunctionComponent<{conversationId: string}> = ({conversationId}) => {
    const prompt = useNextPromptSource(conversationId);
    const {names} = prompt;
    const {assembled, size, contextWindow, charsPerToken, calibrationSamples, imageTokens} = useNextPrompt(prompt);
    const {t} = useTranslation();

    const messageLabel = (message: PromptMessage): string => {
        switch (message.role) {
            case "user":
                return names.user;
            case "assistant":
                return names.char;
            case "system":
                return t("conversation.inspector.reminder");
        }
    };

    const ratio =
        calibrationSamples === 0
            ? t("conversation.inspector.ratioDefault", {ratio: charsPerToken})
            : t("conversation.inspector.ratioMeasured", {ratio: charsPerToken.toFixed(1)});
    return (
        <Stack spacing={1} sx={{flexGrow: 1, minHeight: 0}}>
            <Typography variant="caption">
                {contextWindow
                    ? t("conversation.inspector.sizeOfWindow", {
                          used: formatTokens(size.total),
                          total: formatTokens(contextWindow),
                          ratio
                      })
                    : t("conversation.inspector.size", {used: formatTokens(size.total), ratio})}
            </Typography>
            <Divider />
            <ScrollArea spacing={2} sx={{maxHeight: "60vh"}} data-testid="prompt-inspector-content">
                {assembled.systemParts.map((part, index) => (
                    <Stack key={index} spacing={0.5}>
                        <PartCaption label={part.label} tokens={size.parts[index]?.tokens ?? 0} />
                        <PartText text={part.text} />
                    </Stack>
                ))}
                {assembled.messages.map((message, index) => (
                    <Stack key={index} spacing={0.5}>
                        <PartCaption
                            label={messageLabel(message)}
                            tokens={estimateMessageTokens(message, charsPerToken, imageTokens)}
                        />
                        <PartText text={message.text} />
                        {message.imageId && (
                            <Typography variant="caption">
                                {t("conversation.inspector.withImage", {
                                    tokens: formatTokens(imageTokens(message.imageId))
                                })}
                            </Typography>
                        )}
                    </Stack>
                ))}
                {assembled.thinkingPrefill && (
                    <Stack spacing={0.5}>
                        <PartCaption label={t("conversation.inspector.thinkingPrefill")} tokens={size.prefillTokens} />
                        <PartText text={assembled.thinkingPrefill} />
                    </Stack>
                )}
                <Stack spacing={0.5}>
                    <PartCaption
                        label={t("conversation.inspector.tools", {count: assembled.tools.length})}
                        tokens={size.toolTokens}
                    />
                    {assembled.tools.map(tool => (
                        <Typography key={tool.name} variant="body2">
                            {`${tool.name}: ${tool.description}`}
                        </Typography>
                    ))}
                </Stack>
            </ScrollArea>
        </Stack>
    );
};

/** What the next reply would send the model: the system prompt's parts, the active branch and the tools. */
export const PromptInspectorDialog: React.FunctionComponent<{conversationId: string; onClose: () => void}> = ({
    conversationId,
    onClose
}) => {
    const {t} = useTranslation();
    return (
        <DialogWithClose
            title={t("conversation.inspector.title")}
            onClose={onClose}
            fullWidth
            maxWidth="sm"
            testId="prompt-inspector"
        >
            <DialogContent sx={{display: "flex"}}>
                {/* The model is only needed for the image decision and the context size; errors leave both out. */}
                <Suspense fallback={<CircularProgress sx={{m: "auto"}} />}>
                    <InspectorContent conversationId={conversationId} />
                </Suspense>
            </DialogContent>
        </DialogWithClose>
    );
};
