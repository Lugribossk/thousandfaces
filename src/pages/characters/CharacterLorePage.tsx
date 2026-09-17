import {Alert, MenuItem} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";
import {useParams} from "wouter";

import {importLorebook, parseLorebook} from "../../characters/lorebook.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {EmptyState} from "../../ui/EmptyState.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {PlusIcon} from "../../ui/icons/Icons.tsx";
import {CharacterLayout} from "../CharacterLayout.tsx";

import {LorebookCard} from "./LorebookCard.tsx";

/** The lorebooks linked to a character with their entries, edited in place beside the character's portrait. */
export const CharacterLorePage: React.FunctionComponent = () => {
    const {characterId} = useParams<{characterId: string}>();
    const db = useDb("character", "characterLorebook", "loreEntry", "lorebook");
    const [importError, setImportError] = useState<string | undefined>(undefined);
    const {t} = useTranslation();

    const character = db.findUnique(
        db.query
            .selectFrom("character")
            .select(["id", "name", "subtitle", "avatarImageId"])
            .where("id", "=", characterId)
    );
    const lorebooks = db.findAll(
        db.query
            .selectFrom("lorebook")
            .innerJoin("characterLorebook", "characterLorebook.lorebookId", "lorebook.id")
            .selectAll("lorebook")
            .where("characterLorebook.characterId", "=", characterId)
            .orderBy("characterLorebook.createdAt")
    );
    /** Books the character does not have yet, which the menu offers to link. */
    const otherLorebooks = db.findAll(
        db.query
            .selectFrom("lorebook")
            .select(["id", "name"])
            .where(eb =>
                eb.not(
                    eb.exists(
                        eb
                            .selectFrom("characterLorebook")
                            .select("characterLorebook.lorebookId")
                            .whereRef("characterLorebook.lorebookId", "=", "lorebook.id")
                            .where("characterLorebook.characterId", "=", characterId)
                    )
                )
            )
            .orderBy("name")
    );

    const addLorebook = () => {
        importLorebook(
            db,
            {name: t("character.lore.newBookName", {name: character.name}), description: "", raw: null, entries: []},
            characterId
        );
    };

    const linkLorebook = (lorebookId: string) => {
        db.run(db.query.insertInto("characterLorebook").values({characterId, lorebookId}));
    };

    const importFile = async () => {
        setImportError(undefined);
        const file = await window.files.openFile({
            title: t("lorebooks.importDialogTitle"),
            filters: [{name: t("lorebooks.fileFilter"), extensions: ["json"]}]
        });
        if (!file) {
            return;
        }
        try {
            const book = parseLorebook(JSON.parse(new TextDecoder().decode(file.data)));
            importLorebook(db, {...book, name: book.name || file.name.replace(/\.json$/i, "")}, characterId);
        } catch (error) {
            setImportError(`${file.name}: ${errorMessage(error)}`);
        }
    };

    return (
        <CharacterLayout character={character} backTo={`/characters/${characterId}`} linkFacts>
            <PageHeader title={t("character.lore.title")} variant="h3">
                <DropdownButton icon={<PlusIcon />} align="end" data-testid="add-lorebook">
                    <MenuItem onClick={addLorebook} data-testid="new-lorebook">
                        {t("lorebooks.new")}
                    </MenuItem>
                    <MenuItem onClick={() => void importFile()} data-testid="import-lorebook">
                        {t("lorebooks.import")}
                    </MenuItem>
                    {otherLorebooks.map(lorebook => (
                        <MenuItem
                            key={lorebook.id}
                            onClick={() => linkLorebook(lorebook.id)}
                            data-testid="link-lorebook"
                        >
                            {t("lorebooks.addExisting", {name: lorebook.name})}
                        </MenuItem>
                    ))}
                </DropdownButton>
            </PageHeader>
            {importError && (
                <Alert severity="error" onClose={() => setImportError(undefined)} data-testid="import-error">
                    {importError}
                </Alert>
            )}
            {lorebooks.length === 0 && <EmptyState>{t("character.lore.empty")}</EmptyState>}
            {lorebooks.length > 0 && (
                <ScrollArea spacing={2} padding={2} maxWidth="md" data-testid="lorebook-list">
                    {lorebooks.map(lorebook => (
                        <LorebookCard key={lorebook.id} lorebook={lorebook} characterId={characterId} />
                    ))}
                </ScrollArea>
            )}
        </CharacterLayout>
    );
};
