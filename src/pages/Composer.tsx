import {IconButton, Stack, Tooltip} from "@mui/material";
import {useState} from "react";

import {TextField} from "../ui/form/TextField.tsx";
import {SendIcon, SquareIcon} from "../ui/icons/Icons.tsx";

export type ComposerProps = {
    onSend: (content: string) => void;
    disabled?: boolean;
    placeholder?: string;
    /** When set, a stop button replaces the send button and calls this. */
    onStop?: () => void;
};

/** The message input at the bottom of a conversation. Clears itself after sending. */
export const Composer = ({onSend, disabled = false, placeholder = "Write a message", onStop}: ComposerProps) => {
    const [draft, setDraft] = useState("");

    const send = () => {
        const content = draft.trim();
        if (content === "" || disabled) {
            return;
        }
        onSend(content);
        setDraft("");
    };

    return (
        <Stack direction="row" spacing={1} sx={{alignItems: "flex-end", p: 2}}>
            <TextField
                placeholder={placeholder}
                value={draft}
                onChange={setDraft}
                onSubmit={send}
                multiline
                minRows={1}
                maxRows={6}
                autoFocus
                sx={{flexGrow: 1}}
                testId="composer"
            />
            {onStop && (
                <Tooltip title="Stop generating">
                    <IconButton onClick={onStop} data-testid="stop">
                        <SquareIcon />
                    </IconButton>
                </Tooltip>
            )}
            {!onStop && (
                <Tooltip title="Enter to send, shift-enter to insert a new line">
                    <span>
                        <IconButton onClick={send} disabled={draft.trim() === "" || disabled} data-testid="send">
                            <SendIcon />
                        </IconButton>
                    </span>
                </Tooltip>
            )}
        </Stack>
    );
};
