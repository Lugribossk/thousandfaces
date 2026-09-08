import {Box, CardContent, CircularProgress, IconButton, Popover, Stack, Typography, useTheme} from "@mui/material";
import {useState} from "react";

import {useDb} from "../../db/DatabaseProvider.ts";
import {useActiveModel} from "../../llm/ActiveModelProvider.ts";
import {estimateImageTokens} from "../../llm/imageTokens.ts";
import {formatTokens} from "../../llm/textTokens.ts";
import {sentAttachmentImageIds} from "../../prompt/assembleContext.ts";
import type {PathEntry} from "../../prompt/messageTree.ts";
import {CardHeader} from "../../ui/CardHeader.tsx";

/**
 * How full the model's context is, as a ring that opens a breakdown. Taken from the last reply on the visible branch that
 * reported its token usage: the prompt for the next reply will be roughly that reply's prompt plus the reply itself.
 */
export const ContextUsage = ({path, prompt}: {path: PathEntry[]; prompt: string}) => {
    const theme = useTheme();
    const db = useDb("image");
    const active = useActiveModel();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const measuredIndex = path.findLastIndex(entry => entry.message.promptTokens !== null);
    if (active.contextWindow === undefined || measuredIndex === -1) {
        return null;
    }
    const measured = path[measuredIndex]!.message;
    const promptTokens = measured.promptTokens!;
    const used = promptTokens + (measured.completionTokens ?? 0);
    const fraction = Math.min(1, used / active.contextWindow);
    const nearlyFull = fraction > 0.9;

    // Providers only report the prompt as a whole. The images that went along are estimated per model family, and the
    // rest is split between the system prompt and the messages by their share of the text.
    const before = path.slice(0, measuredIndex).map(entry => entry.message);
    const sentImageIds = active.acceptsImages ? sentAttachmentImageIds(before) : [];
    const imageTokens =
        sentImageIds.length === 0
            ? 0
            : db
                  .findAll(db.query.selectFrom("image").select(["width", "height"]).where("id", "in", sentImageIds))
                  .reduce((sum, image) => sum + estimateImageTokens(active.modelId, image.width, image.height), 0);
    const textTokens = Math.max(0, promptTokens - imageTokens);
    const messageChars = before.reduce((sum, message) => sum + (message.content?.length ?? 0), 0);
    const systemTokens = Math.round((textTokens * prompt.length) / Math.max(1, prompt.length + messageChars));
    const conversationTokens = used - systemTokens - imageTokens;

    const segments: {label: string; tokens: number; color: string; estimate: boolean}[] = [
        {label: "System prompt", tokens: systemTokens, color: theme.palette.primary.dark, estimate: true},
        {label: "Conversation", tokens: conversationTokens, color: theme.palette.primary.light, estimate: true}
    ];
    if (sentImageIds.length > 0) {
        segments.push({
            label: sentImageIds.length === 1 ? "Image" : `Images (${sentImageIds.length})`,
            tokens: imageTokens,
            color: theme.palette.text.action,
            estimate: true
        });
    }
    segments.push({
        label: "Free",
        tokens: Math.max(0, active.contextWindow - used),
        color: theme.palette.divider,
        estimate: false
    });

    return (
        <>
            <IconButton onClick={event => setAnchor(event.currentTarget)} data-testid="context-usage">
                <CircularProgress
                    variant="determinate"
                    value={fraction * 100}
                    size={24}
                    color={nearlyFull ? "error" : "primary"}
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
                slotProps={{paper: {"data-testid": "context-usage-panel", sx: {width: 280}} as object}}
            >
                {/* The popover's paper is the card itself. */}
                <CardHeader
                    title="Context usage"
                    subheader={`${formatTokens(used)} of ${formatTokens(active.contextWindow)} tokens · ${Math.round(fraction * 100)}%`}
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
                                <Typography variant="caption" color="text.secondary" sx={{flexGrow: 1}}>
                                    {segment.label}
                                </Typography>
                                <Typography variant="caption">
                                    {`${segment.estimate ? "~" : ""}${formatTokens(segment.tokens)}`}
                                </Typography>
                            </Stack>
                        ))}
                    </Stack>
                </CardContent>
            </Popover>
        </>
    );
};
