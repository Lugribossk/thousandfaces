import {Button, DialogActions, DialogContent, Typography} from "@mui/material";
import {useTranslation} from "react-i18next";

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
    const {t} = useTranslation();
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
        <DialogWithClose
            title={t("lorebooks.delete.title", {name: lorebook.name})}
            onClose={onClose}
            testId="delete-lorebook-dialog"
        >
            <DialogContent>
                <Typography gutterBottom>{t("lorebooks.delete.body", {count: entryCount})}</Typography>
                {characters.length > 0 && (
                    <Typography gutterBottom>
                        {t("lorebooks.delete.usedBy", {
                            names: characters.map(character => character.name).join(", ")
                        })}
                    </Typography>
                )}
                <Typography>{t("common.noUndo")}</Typography>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>{t("common.cancel")}</Button>
                <Button variant="contained" color="error" onClick={remove} data-testid="confirm-delete-lorebook">
                    {t("common.delete")}
                </Button>
            </DialogActions>
        </DialogWithClose>
    );
};
