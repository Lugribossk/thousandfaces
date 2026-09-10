import {Box, MenuItem, Typography} from "@mui/material";
import {useState} from "react";
import {Redirect, useLocation, useParams} from "wouter";

import {useDb} from "../../db/useDb.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {EllipsisVerticalIcon} from "../../ui/icons/Icons.tsx";
import {DeleteLorebookDialog} from "../DeleteLorebookDialog.tsx";
import {LorebookEditor} from "../LorebookEditor.tsx";

/** One lorebook with its entries, edited in place. */
export const LorebookPage = () => {
    const {lorebookId} = useParams<{lorebookId: string}>();
    const db = useDb("character", "characterLorebook", "lorebook");
    const [, navigate] = useLocation();
    const [confirmingDelete, setConfirmingDelete] = useState(false);

    const lorebook = db.findOne(db.query.selectFrom("lorebook").selectAll().where("id", "=", lorebookId));
    if (!lorebook) {
        return <Redirect to="/lorebooks" replace />;
    }
    const characters = db.findAll(
        db.query
            .selectFrom("character")
            .innerJoin("characterLorebook", "characterLorebook.characterId", "character.id")
            .select("character.name")
            .where("characterLorebook.lorebookId", "=", lorebookId)
            .orderBy("character.name")
    );

    return (
        <>
            <PageHeader
                backTo="/lorebooks"
                title={
                    <Box sx={{flexGrow: 1, minWidth: 0}}>
                        <Typography variant="h3" noWrap>
                            {lorebook.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" noWrap sx={{display: "block"}}>
                            {characters.length === 0
                                ? "Not used by any character"
                                : `Used by ${characters.map(character => character.name).join(", ")}`}
                        </Typography>
                    </Box>
                }
            >
                <DropdownButton icon={<EllipsisVerticalIcon />} align="end" data-testid="lorebook-menu">
                    <MenuItem onClick={() => setConfirmingDelete(true)} data-testid="delete-lorebook">
                        Delete lorebook
                    </MenuItem>
                </DropdownButton>
            </PageHeader>
            {confirmingDelete && (
                <DeleteLorebookDialog
                    lorebook={lorebook}
                    onDeleted={() => navigate("/lorebooks", {replace: true})}
                    onClose={() => setConfirmingDelete(false)}
                />
            )}
            <ScrollArea padding={2} data-testid="lorebook-page">
                <LorebookEditor lorebook={lorebook} />
            </ScrollArea>
        </>
    );
};
