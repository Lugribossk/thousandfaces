import {Box, MenuItem, Typography} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";
import {Redirect, useLocation, useParams} from "wouter";

import {useDb} from "../../db/useDb.ts";
import {NavItem, NavList} from "../../ui/NavList.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {SidebarLayout} from "../../ui/SidebarLayout.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {EllipsisVerticalIcon} from "../../ui/icons/Icons.tsx";
import {DeleteLorebookDialog} from "../DeleteLorebookDialog.tsx";
import {LorebookEditor} from "../LorebookEditor.tsx";

/** One lorebook with its entries, edited in place, with the other lorebooks in the sidebar to switch to. */
export const LorebookPage: React.FunctionComponent = () => {
    const {lorebookId} = useParams<{lorebookId: string}>();
    const db = useDb("character", "characterLorebook", "lorebook");
    const [, navigate] = useLocation();
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const {t} = useTranslation();

    const lorebook = db.findOne(db.query.selectFrom("lorebook").selectAll().where("id", "=", lorebookId));
    if (!lorebook) {
        return <Redirect to="/lorebooks" replace />;
    }
    const lorebooks = db.findAll(db.query.selectFrom("lorebook").select(["id", "name"]).orderBy("name"));
    const characters = db.findAll(
        db.query
            .selectFrom("character")
            .innerJoin("characterLorebook", "characterLorebook.characterId", "character.id")
            .select("character.name")
            .where("characterLorebook.lorebookId", "=", lorebookId)
            .orderBy("character.name")
    );

    return (
        <SidebarLayout
            title={t("nav.lorebooks")}
            backTo="/lorebooks"
            sidebarTestId="lorebooks-sidebar"
            sidebar={
                <ScrollArea padding={1}>
                    <NavList>
                        {lorebooks.map(entry => (
                            <NavItem
                                key={entry.id}
                                label={entry.name}
                                href={`/lorebooks/${entry.id}`}
                                selected={entry.id === lorebookId}
                                testId="lorebook-link"
                            />
                        ))}
                    </NavList>
                </ScrollArea>
            }
        >
            <PageHeader
                title={
                    <Box sx={{flexGrow: 1, minWidth: 0}}>
                        <Typography variant="h3" noWrap>
                            {lorebook.name}
                        </Typography>
                        <Typography variant="caption" noWrap sx={{display: "block"}}>
                            {characters.length === 0
                                ? t("lorebooks.notUsed")
                                : t("lorebooks.usedBy", {
                                      names: characters.map(character => character.name).join(", ")
                                  })}
                        </Typography>
                    </Box>
                }
            >
                <DropdownButton icon={<EllipsisVerticalIcon />} align="end" data-testid="lorebook-menu">
                    <MenuItem onClick={() => setConfirmingDelete(true)} data-testid="delete-lorebook">
                        {t("lorebooks.deleteLorebook")}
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
            <ScrollArea padding={2} maxWidth="md" data-testid="lorebook-page">
                <LorebookEditor lorebook={lorebook} />
            </ScrollArea>
        </SidebarLayout>
    );
};
