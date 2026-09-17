import {Card, CardContent, MenuItem} from "@mui/material";
import type {Selectable} from "kysely";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";

import type {Lorebook} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {CardHeader} from "../../ui/CardHeader.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {EllipsisVerticalIcon} from "../../ui/icons/Icons.tsx";
import {DeleteLorebookDialog} from "../DeleteLorebookDialog.tsx";
import {LorebookEditor} from "../LorebookEditor.tsx";

/** One of a character's lorebooks, edited in place, with a menu to take it off the character or delete it outright. */
export const LorebookCard: React.FunctionComponent<{lorebook: Selectable<Lorebook>; characterId: string}> = ({
    lorebook,
    characterId
}) => {
    const db = useDb("characterLorebook", "loreEntry", "lorebook");
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const {t} = useTranslation();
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
                subheader={t("lorebooks.entryCount", {count})}
                action={
                    <DropdownButton icon={<EllipsisVerticalIcon />} align="end" data-testid="lorebook-menu">
                        <MenuItem href={`/lorebooks/${lorebook.id}`} data-testid="open-lorebook">
                            {t("lorebooks.openPage")}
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
                            {t("lorebooks.removeFromCharacter")}
                        </MenuItem>
                        <MenuItem onClick={() => setConfirmingDelete(true)} data-testid="delete-lorebook">
                            {t("lorebooks.deleteLorebook")}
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
