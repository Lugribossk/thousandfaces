import {Box, ButtonBase, CircularProgress, Collapse, Typography} from "@mui/material";
import {useState} from "react";

import {BrainIcon, ChevronDownIcon, ChevronRightIcon} from "../ui/icons/Icons.tsx";

/**
 * A reply's thinking, collapsed to a one-line indicator since it is rarely worth reading. While the model is still
 * thinking the indicator doubles as the progress spinner, and the text can be expanded to watch it stream in.
 */
export const ThinkingBlock = ({thinking, streaming}: {thinking: string; streaming: boolean}) => {
    const [expanded, setExpanded] = useState(false);
    return (
        <Box sx={{mb: 0.5}}>
            <ButtonBase
                onClick={() => setExpanded(!expanded)}
                disableRipple
                sx={{
                    gap: 0.5,
                    color: "text.secondary",
                    typography: "caption",
                    borderRadius: 1,
                    "&:hover": {color: "text.primary"}
                }}
                data-testid="thinking-toggle"
            >
                <BrainIcon fontSize="inherit" />
                <span>{streaming ? "Thinking" : "Thought"}</span>
                {streaming && <CircularProgress size={10} color="inherit" />}
                {expanded && <ChevronDownIcon fontSize="inherit" />}
                {!expanded && <ChevronRightIcon fontSize="inherit" />}
            </ButtonBase>
            <Collapse in={expanded}>
                <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{
                        display: "block",
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                        userSelect: "text",
                        my: 0.5,
                        ml: 0.75,
                        pl: 1.25,
                        borderLeft: 2,
                        borderColor: "divider"
                    }}
                    data-testid="message-thinking"
                >
                    {thinking}
                </Typography>
            </Collapse>
        </Box>
    );
};
