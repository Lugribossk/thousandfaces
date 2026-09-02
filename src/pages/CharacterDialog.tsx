import {useState} from "react";
import {useLocation} from "wouter";

import {useDb} from "../db/DatabaseProvider.ts";
import {Button} from "../ui/Button.tsx";
import {Dialog, DialogActions, DialogContent} from "../ui/Dialog.tsx";
import {Stack} from "../ui/Stack.tsx";
import {TextField} from "../ui/TextField.tsx";

/** Creates a character and navigates to it. */
export const CharacterDialog = ({onClose}: {onClose: () => void}) => {
    const db = useDb("character");
    const [, navigate] = useLocation();
    const [name, setName] = useState("");
    const [prompt, setPrompt] = useState("");
    const [firstMessage, setFirstMessage] = useState("");

    const create = () => {
        const id = db.run(
            db.query
                .insertInto("character")
                .values({
                    name: name.trim(),
                    prompt,
                    firstMessage
                })
                .returning("id")
        ).id;
        onClose();
        navigate(`/characters/${id}`);
    };

    return (
        <Dialog title="New character" onClose={onClose} style={{width: 480}} testId="character-dialog">
            <DialogContent>
                <Stack spacing={2}>
                    <TextField
                        label="Name"
                        value={name}
                        onChange={setName}
                        autoFocus
                        fullWidth
                        testId="character-name"
                    />
                    <TextField
                        label="Prompt"
                        helperText="Copied into each new conversation, where it can be tweaked before the first message."
                        value={prompt}
                        onChange={setPrompt}
                        multiline
                        maxRows={8}
                        fullWidth
                        testId="character-prompt"
                    />
                    <TextField
                        label="First message"
                        helperText="Opens every new conversation."
                        value={firstMessage}
                        onChange={setFirstMessage}
                        multiline
                        maxRows={6}
                        fullWidth
                        testId="character-first-message"
                    />
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button variant="text" onClick={onClose}>
                    Cancel
                </Button>
                <Button onClick={create} disabled={name.trim() === ""} testId="character-create">
                    Create
                </Button>
            </DialogActions>
        </Dialog>
    );
};
