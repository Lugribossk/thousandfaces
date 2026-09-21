import {
    Box,
    Button,
    CardContent,
    CircularProgress,
    IconButton,
    Popover,
    Stack,
    Typography,
    useTheme
} from "@mui/material";
import {sumBy} from "es-toolkit";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";

import {formatTokens} from "../../llm/textTokens.ts";
import {memoriesPartLabel, summaryPartLabel} from "../../prompt/contextBudget.ts";
import {CardHeader} from "../../ui/CardHeader.tsx";
import {ScrollTextIcon} from "../../ui/icons/Icons.tsx";

import {useNextPrompt, useNextPromptSource} from "./useNextPrompt.ts";

/**
 * How full the model's context is, as a ring that opens a breakdown. Estimated from what the next reply would send at
 * the model's measured characters per token, so it moves as soon as a message is added or the branch changes.
 */
export const ContextUsage: React.FunctionComponent<{conversationId: string; onSummarize: () => void}> = ({
    conversationId,
    onSummarize
}) => {
    const theme = useTheme();
    const {size, fit, contextWindow} = useNextPrompt(useNextPromptSource(conversationId));
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const {t} = useTranslation();
    if (contextWindow === undefined || fit === undefined) {
        return null;
    }
    const fraction = Math.min(1, size.total / contextWindow);

    const partTokens = (label: string) => size.parts.find(part => part.label === label)?.tokens ?? 0;
    const summaryTokens = partTokens(summaryPartLabel);
    const memoryTokens = partTokens(memoriesPartLabel);
    // The tools and the thinking prefill are fixed instruction text too, so they count with the system prompt.
    const systemTokens =
        sumBy(size.parts, part => part.tokens) - summaryTokens - memoryTokens + size.toolTokens + size.prefillTokens;
    const segments: {label: string; tokens: number; color: string}[] = [
        {label: t("conversation.usage.systemPrompt"), tokens: systemTokens, color: theme.palette.primary.dark}
    ];
    if (memoryTokens > 0) {
        segments.push({
            label: t("conversation.usage.memories"),
            tokens: memoryTokens,
            color: theme.palette.text.dialogue
        });
    }
    if (summaryTokens > 0) {
        segments.push({label: summaryPartLabel, tokens: summaryTokens, color: theme.palette.primary.main});
    }
    segments.push({
        label: t("conversation.usage.conversation"),
        tokens: size.messageTokens,
        color: theme.palette.primary.light
    });
    if (size.imageTokens > 0) {
        segments.push({
            label: t("conversation.usage.images"),
            tokens: size.imageTokens,
            color: theme.palette.text.action
        });
    }
    segments.push({
        label: t("conversation.usage.free"),
        tokens: Math.max(0, contextWindow - size.total),
        color: theme.palette.divider
    });

    return (
        <>
            <IconButton onClick={event => setAnchor(event.currentTarget)} data-testid="context-usage">
                <CircularProgress
                    variant="determinate"
                    value={fraction * 100}
                    size={24}
                    color={fit.state === "fits" ? "primary" : "error"}
                    // A faint full circle behind the arc, so the free part reads as the rest of the ring.
                    enableTrackSlot
                    sx={{"& .MuiCircularProgress-track": {color: "text.disabled"}}}
                />
            </IconButton>
            <Popover
                open={anchor !== null}
                anchorEl={anchor}
                onClose={() => setAnchor(null)}
                anchorOrigin={{vertical: "bottom", horizontal: "right"}}
                transformOrigin={{vertical: "top", horizontal: "right"}}
                slotProps={{paper: {"data-testid": "context-usage-panel", sx: {width: 300}} as object}}
            >
                {/* The popover's paper is the card itself. */}
                <CardHeader
                    title={t("conversation.usage.title")}
                    subheader={t("conversation.usage.summary", {
                        used: formatTokens(size.total),
                        total: formatTokens(contextWindow),
                        percent: Math.round(fraction * 100)
                    })}
                />
                <CardContent component={Stack} spacing={1.5}>
                    <Stack direction="row" sx={{height: 8, borderRadius: 1, overflow: "hidden"}}>
                        {segments.map(segment => (
                            <Box
                                key={segment.label}
                                sx={{flexGrow: segment.tokens, flexBasis: 0, height: "100%", bgcolor: segment.color}}
                            />
                        ))}
                    </Stack>
                    <Stack spacing={0.5}>
                        {segments.map(segment => (
                            <Stack key={segment.label} direction="row" spacing={1} sx={{alignItems: "center"}}>
                                <Box sx={{width: 8, height: 8, borderRadius: "50%", bgcolor: segment.color}} />
                                <Typography variant="caption" sx={{flexGrow: 1}}>
                                    {segment.label}
                                </Typography>
                                <Typography variant="caption" color="text.primary">
                                    {`~${formatTokens(segment.tokens)}`}
                                </Typography>
                            </Stack>
                        ))}
                    </Stack>
                    {fit.state !== "fits" && (
                        <Button
                            variant="outlined"
                            size="small"
                            startIcon={<ScrollTextIcon />}
                            onClick={() => {
                                setAnchor(null);
                                onSummarize();
                            }}
                            data-testid="context-usage-summarize"
                        >
                            {t("conversation.usage.summarize")}
                        </Button>
                    )}
                </CardContent>
            </Popover>
        </>
    );
};
