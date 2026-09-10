import {Alert, Box, MenuItem, Stack, Typography} from "@mui/material";
import {useState} from "react";
import {useParams} from "wouter";

import {importLorebook, parseLorebook} from "../../characters/lorebook.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {EmptyState} from "../../ui/EmptyState.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {PlusIcon} from "../../ui/icons/Icons.tsx";

import {LorebookCard} from "./LorebookCard.tsx";

/** The lorebooks linked to a character with their entries, edited in place. */
export const CharacterLorePage = () => {
    const {characterId} = useParams<{characterId: string}>();
    const db = useDb("character", "characterLorebook", "loreEntry", "lorebook");
    const [importError, setImportError] = useState<string | undefined>(undefined);

    const character = db.findUnique(db.query.selectFrom("character").select("name").where("id", "=", characterId));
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
        importLorebook(db, {name: `${character.name}'s lore`, description: "", raw: null, entries: []}, characterId);
    };

    const linkLorebook = (lorebookId: string) => {
        db.run(db.query.insertInto("characterLorebook").values({characterId, lorebookId}));
    };

    const importFile = async () => {
        setImportError(undefined);
        const file = await window.files.openFile({
            title: "Import a lorebook",
            filters: [{name: "Lorebooks", extensions: ["json"]}]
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
        <Stack sx={{flexGrow: 1, minHeight: 0}} data-testid="character-lore-page">
            <PageHeader
                backTo={`/characters/${characterId}`}
                title={
                    <Box sx={{flexGrow: 1, minWidth: 0}}>
                        <Typography variant="h3">Lore</Typography>
                        <Typography variant="caption" color="text.secondary">
                            {character.name}
                        </Typography>
                    </Box>
                }
            >
                <DropdownButton icon={<PlusIcon />} align="end" data-testid="add-lorebook">
                    <MenuItem onClick={addLorebook} data-testid="new-lorebook">
                        New lorebook
                    </MenuItem>
                    <MenuItem onClick={() => void importFile()} data-testid="import-lorebook">
                        Import lorebook
                    </MenuItem>
                    {otherLorebooks.map(lorebook => (
                        <MenuItem
                            key={lorebook.id}
                            onClick={() => linkLorebook(lorebook.id)}
                            data-testid="link-lorebook"
                        >
                            {`Add ${lorebook.name}`}
                        </MenuItem>
                    ))}
                </DropdownButton>
            </PageHeader>
            {importError && (
                <Alert severity="error" onClose={() => setImportError(undefined)} data-testid="import-error">
                    {importError}
                </Alert>
            )}
            {lorebooks.length === 0 && (
                <EmptyState>
                    No lore yet. Entries are sent to the model when their keywords come up in the conversation.
                </EmptyState>
            )}
            {lorebooks.length > 0 && (
                <ScrollArea spacing={2} padding={2} data-testid="lorebook-list">
                    {lorebooks.map(lorebook => (
                        <LorebookCard key={lorebook.id} lorebook={lorebook} characterId={characterId} />
                    ))}
                </ScrollArea>
            )}
        </Stack>
    );
};
