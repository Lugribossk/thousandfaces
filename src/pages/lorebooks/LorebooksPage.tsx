import {Alert, Card, CardActionArea, CardContent, MenuItem, Typography} from "@mui/material";
import {useState} from "react";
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
export const LorebooksPage = () => {
    const db = useDb("character", "characterLorebook", "loreEntry", "lorebook");
    const [, navigate] = useLocation();
    const [importError, setImportError] = useState<string | undefined>(undefined);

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
            title: "Import lorebooks",
            filters: [{name: "Lorebooks", extensions: ["json"]}]
        });
        if (files.length > 0) {
            importFiles(files);
        }
    };

    const newLorebook = () => {
        const id = importLorebook(db, {name: "New lorebook", description: "", raw: null, entries: []});
        navigate(`/lorebooks/${id}`);
    };

    return (
        <LibraryLayout active="lorebooks">
            <FileDropArea hint="Drop lorebooks to import" onFiles={importFiles} data-testid="lorebooks-page">
                <PageHeader title="Lorebooks" variant="h3">
                    <DropdownButton
                        label="Add lorebook"
                        startIcon={<PlusIcon />}
                        align="end"
                        data-testid="add-lorebook"
                    >
                        <MenuItem onClick={newLorebook} data-testid="new-lorebook">
                            New lorebook
                        </MenuItem>
                        <MenuItem onClick={() => void importFile()} data-testid="import-lorebook">
                            Import lorebooks
                        </MenuItem>
                    </DropdownButton>
                </PageHeader>
                {importError && (
                    <Alert severity="error" onClose={() => setImportError(undefined)} data-testid="import-error">
                        {importError}
                    </Alert>
                )}
                <ScrollArea spacing={2} padding={2} maxWidth="md" data-testid="lorebook-list">
                    <Typography color="text.secondary">
                        A lorebook is a set of facts about the world, each with keywords. When a keyword comes up in a
                        conversation, the fact is sent to the model along with the messages. A lorebook can be used by
                        multiple characters.
                    </Typography>
                    {lorebooks.length === 0 && <Typography color="text.secondary">No lorebooks yet.</Typography>}
                    {lorebooks.map(lorebook => (
                        <Card key={lorebook.id}>
                            <CardActionArea href={`/lorebooks/${lorebook.id}`} data-testid="lorebook-card">
                                <CardContent sx={{py: 1.5}}>
                                    <Typography variant="subtitle1" noWrap sx={{lineHeight: 1.3}}>
                                        {lorebook.name}
                                    </Typography>
                                    <Typography variant="body2" color="text.secondary" noWrap>
                                        {[
                                            `${lorebook.entryCount} ${lorebook.entryCount === 1 ? "entry" : "entries"}`,
                                            lorebook.characterNames ?? "No characters"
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
