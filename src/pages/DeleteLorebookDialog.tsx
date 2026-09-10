import {Button, DialogActions, DialogContent, Typography} from "@mui/material";

import {useDb} from "../db/useDb.ts";
import {DialogWithClose} from "../ui/DialogWithClose.tsx";

type DeleteLorebookDialogProps = {
    lorebook: {id: string; name: string};
    /** Called after the book is gone, e.g. to leave its page. */
    onDeleted?: () => void;
    onClose: () => void;
};

/** Asks before deleting a lorebook, spelling out what goes with it and who was using it. */
export const DeleteLorebookDialog = ({lorebook, onDeleted, onClose}: DeleteLorebookDialogProps) => {
    const db = useDb("character", "characterLorebook", "loreEntry", "lorebook");
    const {count: entryCount} = db.findUnique(
        db.query
            .selectFrom("loreEntry")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("lorebookId", "=", lorebook.id)
    );
    const characters = db.findAll(
        db.query
            .selectFrom("character")
            .innerJoin("characterLorebook", "characterLorebook.characterId", "character.id")
            .select("character.name")
            .where("characterLorebook.lorebookId", "=", lorebook.id)
            .orderBy("character.name")
    );

    const remove = () => {
        db.run(db.query.deleteFrom("lorebook").where("id", "=", lorebook.id));
        onClose();
        onDeleted?.();
    };

    return (
        <DialogWithClose title={`Delete ${lorebook.name}`} onClose={onClose} testId="delete-lorebook-dialog">
            <DialogContent>
                <Typography gutterBottom>
                    {`This permanently deletes the lorebook and its ${entryCount} ${entryCount === 1 ? "entry" : "entries"}.`}
                </Typography>
                {characters.length > 0 && (
                    <Typography gutterBottom>
                        {`It is used by ${characters.map(character => character.name).join(", ")}, whose conversations will no longer get its facts.`}
                    </Typography>
                )}
                <Typography>There is no undo.</Typography>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Cancel</Button>
                <Button variant="contained" color="error" onClick={remove} data-testid="confirm-delete-lorebook">
                    Delete
                </Button>
            </DialogActions>
        </DialogWithClose>
    );
};
