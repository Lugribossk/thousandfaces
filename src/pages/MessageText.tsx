import {Typography} from "@mui/material";

/** A message body. Plain for now, with the roleplay formatting from parseSpans to be applied later. */
export const MessageText = ({text, testId}: {text: string; testId?: string}) => (
    <Typography sx={{whiteSpace: "pre-wrap", overflowWrap: "anywhere", userSelect: "text"}} data-testid={testId}>
        {text}
    </Typography>
);
