import {Card, CardContent, MenuItem} from "@mui/material";
import type {Selectable} from "kysely";
import {useState} from "react";

import type {Lorebook} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {CardHeader} from "../../ui/CardHeader.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {EllipsisVerticalIcon} from "../../ui/icons/Icons.tsx";
import {DeleteLorebookDialog} from "../DeleteLorebookDialog.tsx";
import {LorebookEditor} from "../LorebookEditor.tsx";

/** One of a character's lorebooks, edited in place, with a menu to take it off the character or delete it outright. */
export const LorebookCard = ({lorebook, characterId}: {lorebook: Selectable<Lorebook>; characterId: string}) => {
    const db = useDb("characterLorebook", "loreEntry", "lorebook");
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const {count} = db.findUnique(
        db.query
            .selectFrom("loreEntry")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("lorebookId", "=", lorebook.id)
    );

    return (
        <Card data-testid="lorebook">
            <CardHeader
                title={lorebook.name}
                subheader={`${count} ${count === 1 ? "entry" : "entries"}`}
                action={
                    <DropdownButton icon={<EllipsisVerticalIcon />} align="end" data-testid="lorebook-menu">
                        <MenuItem href={`/lorebooks/${lorebook.id}`} data-testid="open-lorebook">
                            Open lorebook page
                        </MenuItem>
                        <MenuItem
                            onClick={() =>
                                db.run(
                                    db.query
                                        .deleteFrom("characterLorebook")
                                        .where("characterId", "=", characterId)
                                        .where("lorebookId", "=", lorebook.id)
                                )
                            }
                            data-testid="unlink-lorebook"
                        >
                            Remove from character
                        </MenuItem>
                        <MenuItem onClick={() => setConfirmingDelete(true)} data-testid="delete-lorebook">
                            Delete lorebook
                        </MenuItem>
                    </DropdownButton>
                }
            />
            {confirmingDelete && (
                <DeleteLorebookDialog lorebook={lorebook} onClose={() => setConfirmingDelete(false)} />
            )}
            <CardContent>
                <LorebookEditor lorebook={lorebook} />
            </CardContent>
        </Card>
    );
};
