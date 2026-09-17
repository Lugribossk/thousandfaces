import {Alert, Card, CardActionArea, CardContent, MenuItem, Typography} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";
import {useLocation} from "wouter";

import {importLorebook, parseLorebook} from "../../characters/lorebook.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {FileDropArea} from "../../ui/FileDropArea.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {PlusIcon} from "../../ui/icons/Icons.tsx";
import {LibraryLayout} from "../LibraryLayout.tsx";

/** Every lorebook, linked to a character or not, each opening its own page. */
export const LorebooksPage: React.FunctionComponent = () => {
    const db = useDb("character", "characterLorebook", "loreEntry", "lorebook");
    const [, navigate] = useLocation();
    const [importError, setImportError] = useState<string | undefined>(undefined);
    const {t} = useTranslation();

    const lorebooks = db.findAll(
        db.query
            .selectFrom("lorebook")
            .select(eb => [
                "lorebook.id",
                "lorebook.name",
                eb
                    .selectFrom("loreEntry")
                    .select(eb2 => eb2.fn.countAll<number>().as("count"))
                    .whereRef("loreEntry.lorebookId", "=", "lorebook.id")
                    .as("entryCount"),
                eb
                    .selectFrom("character")
                    .innerJoin("characterLorebook", "characterLorebook.characterId", "character.id")
                    .select(eb2 => eb2.fn.agg<string | null>("group_concat", ["character.name", eb2.val(", ")]).as("x"))
                    .whereRef("characterLorebook.lorebookId", "=", "lorebook.id")
                    .as("characterNames")
            ])
            .orderBy("lorebook.name")
    );

    /** Imports the files in order and opens the last one. A bad file stops there, with the ones before it imported. */
    const importFiles = (files: {name: string; data: Uint8Array}[]) => {
        setImportError(undefined);
        let lastId: string | undefined;
        for (const file of files) {
            try {
                const book = parseLorebook(JSON.parse(new TextDecoder().decode(file.data)));
                lastId = importLorebook(db, {...book, name: book.name || file.name.replace(/\.json$/i, "")});
            } catch (error) {
                setImportError(`${file.name}: ${errorMessage(error)}`);
                return;
            }
        }
        if (lastId && files.length === 1) {
            navigate(`/lorebooks/${lastId}`);
        }
    };

    const importFile = async () => {
        const files = await window.files.openFiles({
            title: t("lorebooks.importMany"),
            filters: [{name: t("lorebooks.fileFilter"), extensions: ["json"]}]
        });
        if (files.length > 0) {
            importFiles(files);
        }
    };

    const newLorebook = () => {
        const id = importLorebook(db, {name: t("lorebooks.new"), description: "", raw: null, entries: []});
        navigate(`/lorebooks/${id}`);
    };

    return (
        <LibraryLayout active="lorebooks">
            <FileDropArea hint={t("lorebooks.dropHint")} onFiles={importFiles} data-testid="lorebooks-page">
                <PageHeader title={t("nav.lorebooks")} variant="h3">
                    <DropdownButton
                        label={t("lorebooks.add")}
                        startIcon={<PlusIcon />}
                        align="end"
                        data-testid="add-lorebook"
                    >
                        <MenuItem onClick={newLorebook} data-testid="new-lorebook">
                            {t("lorebooks.new")}
                        </MenuItem>
                        <MenuItem onClick={() => void importFile()} data-testid="import-lorebook">
                            {t("lorebooks.importMany")}
                        </MenuItem>
                    </DropdownButton>
                </PageHeader>
                {importError && (
                    <Alert severity="error" onClose={() => setImportError(undefined)} data-testid="import-error">
                        {importError}
                    </Alert>
                )}
                <ScrollArea spacing={2} padding={2} maxWidth="md" data-testid="lorebook-list">
                    <Typography color="text.secondary">{t("lorebooks.intro")}</Typography>
                    {lorebooks.length === 0 && <Typography color="text.secondary">{t("lorebooks.empty")}</Typography>}
                    {lorebooks.map(lorebook => (
                        <Card key={lorebook.id}>
                            <CardActionArea href={`/lorebooks/${lorebook.id}`} data-testid="lorebook-card">
                                <CardContent sx={{py: 1.5}}>
                                    <Typography variant="subtitle1" noWrap sx={{lineHeight: 1.3}}>
                                        {lorebook.name}
                                    </Typography>
                                    <Typography variant="body2" color="text.secondary" noWrap>
                                        {[
                                            t("lorebooks.entryCount", {count: lorebook.entryCount ?? 0}),
                                            lorebook.characterNames ?? t("lorebooks.noCharacters")
                                        ].join(" · ")}
                                    </Typography>
                                </CardContent>
                            </CardActionArea>
                        </Card>
                    ))}
                </ScrollArea>
            </FileDropArea>
        </LibraryLayout>
    );
};
