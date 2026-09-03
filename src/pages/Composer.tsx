import {useState} from "react";

import {IconButton} from "../ui/IconButton.tsx";
import {Stack} from "../ui/Stack.tsx";
import {TextField} from "../ui/TextField.tsx";
import {Tooltip} from "../ui/Tooltip.tsx";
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
        <Stack direction="row" spacing={1} style={{alignItems: "flex-end", p: 2}}>
            <TextField
                placeholder={placeholder}
                value={draft}
                onChange={setDraft}
                onSubmit={send}
                multiline
                minRows={1}
                maxRows={6}
                autoFocus
                style={{flexGrow: 1}}
                testId="composer"
            />
            {onStop !== undefined && (
                <Tooltip title="Stop generating">
                    <IconButton onClick={onStop} testId="stop">
                        <SquareIcon />
                    </IconButton>
                </Tooltip>
            )}
            {onStop === undefined && (
                <Tooltip title="Enter to send, shift-enter to insert a new line">
                    <IconButton onClick={send} disabled={draft.trim() === "" || disabled} testId="send">
                        <SendIcon />
                    </IconButton>
                </Tooltip>
            )}
        </Stack>
    );
};
