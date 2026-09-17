import {Box, Typography} from "@mui/material";
import React, {Fragment} from "react";

import {MessageText} from "./MessageText.tsx";

/**
 * A character's example dialogue as a transcript: "Name: line" rows get a speaker label and the message formatting, and
 * the <START> separators between exchanges become a gap.
 */
export const ExampleDialogue: React.FunctionComponent<{text: string}> = ({text}) => {
    const rows = text
        .split("\n")
        .map(line => line.trim())
        .filter(line => line !== "")
        // A separator before the first exchange would only be a gap.
        .filter((line, index) => index > 0 || line !== "<START>");
    // One grid for the whole transcript, so the speaker column is as wide as the longest name.
    const fullRow = {gridColumn: "1 / -1"};
    return (
        <Box sx={{display: "grid", gridTemplateColumns: "max-content 1fr", columnGap: 1, rowGap: 0.5}}>
            {rows.map((line, index) => {
                if (line === "<START>") {
                    return <Box key={index} sx={{...fullRow, height: 8}} />;
                }
                const match = /^([^:]{1,40}):\s*(.*)$/.exec(line);
                if (!match) {
                    return (
                        <Box key={index} sx={fullRow}>
                            <MessageText text={line} />
                        </Box>
                    );
                }
                return (
                    <Fragment key={index}>
                        <Typography variant="caption" color="text.secondary" sx={{fontWeight: "medium", pt: 0.25}}>
                            {match[1]}
                        </Typography>
                        <MessageText text={match[2]!} />
                    </Fragment>
                );
            })}
        </Box>
    );
};
