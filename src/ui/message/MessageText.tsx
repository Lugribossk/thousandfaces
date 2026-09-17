import {Typography} from "@mui/material";
import React from "react";

import {parseSpans, type SpanKind} from "./formatting.ts";

// Narration is the plain text. Speech and actions each have their own color, emphasis inside speech is bold in the
// speech color, and asides out of character step back into the secondary color.
const spanSx: Record<SpanKind, object> = {
    narration: {},
    dialog: {color: "text.dialogue", userSelect: "text"},
    action: {fontStyle: "italic", color: "text.action", userSelect: "text"},
    emphasis: {fontWeight: "bold", color: "text.dialogue", userSelect: "text"},
    aside: {color: "text.secondary", userSelect: "text"}
};

/** A message body with the roleplay conventions from parseSpans styled. */
export const MessageText: React.FunctionComponent<{text: string; testId?: string}> = ({text, testId}) => (
    // Prose gets more leading than the UI text around it.
    <Typography
        sx={{whiteSpace: "pre-wrap", overflowWrap: "anywhere", userSelect: "text", lineHeight: 1.55}}
        data-testid={testId}
    >
        {parseSpans(text).map((span, index) => {
            if (span.kind === "narration") {
                return span.text;
            }
            return (
                <Typography key={index} component="span" variant="inherit" sx={spanSx[span.kind]} data-span={span.kind}>
                    {span.text}
                </Typography>
            );
        })}
    </Typography>
);
