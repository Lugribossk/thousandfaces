import {Alert, Avatar, Box, Card, CardActionArea, CardContent, MenuItem, Typography} from "@mui/material";
import React, {useDeferredValue, useState} from "react";
import {useTranslation} from "react-i18next";
import {useLocation} from "wouter";
import {useHistoryState} from "wouter/use-browser-location";

import {importCharacterCard} from "../../characters/characterCard.ts";
import {fetchGreetingImages} from "../../characters/greetings.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {StoredImage} from "../../images/StoredImage.tsx";
import {EmptyState} from "../../ui/EmptyState.tsx";
import {FileDropArea} from "../../ui/FileDropArea.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {SearchField} from "../../ui/form/SearchField.tsx";
import {PlusIcon} from "../../ui/icons/Icons.tsx";

import type {CharacterPageState} from "./CharacterPage.tsx";

/** What a back link to this page may leave in the history state. */
type CharacterListState = {
    /** The search to start with. */
    search: string;
};

/** The narrowest a card gets; the grid fits as many as the width allows and stretches them evenly. */
const cardWidth = 180;

/**
 * A character as a portrait plate with the name under it. The plate is always 2:3 and the text always two lines, so the
 * cards line up whatever the images' proportions, with wider images cropped to the middle and taller ones to the top.
 */
const CharacterCard: React.FunctionComponent<{
    character: {id: string; name: string; subtitle: string; avatarImageId: string | null};
    hrefState?: unknown;
}> = ({character, hrefState}) => (
    <Card>
        <CardActionArea href={`/characters/${character.id}`} hrefState={hrefState} data-testid="character-card">
            <Box sx={{aspectRatio: "2 / 3", display: "flex"}}>
                {character.avatarImageId !== null && (
                    <StoredImage imageId={character.avatarImageId} width="100%" height="100%" align="top" />
                )}
                {character.avatarImageId === null && (
                    <Avatar
                        variant="square"
                        sx={{width: "100%", height: "100%", fontSize: "4rem", bgcolor: "primary.main"}}
                    >
                        {character.name.trim().charAt(0).toUpperCase()}
                    </Avatar>
                )}
            </Box>
            <CardContent sx={{py: 1.5}}>
                <Typography variant="subtitle1" noWrap sx={{lineHeight: 1.3}}>
                    {character.name}
                </Typography>
                {/* Kept as a line even when empty, so the cards stay the same height. */}
                <Typography variant="body2" color="text.secondary" noWrap>
                    {character.subtitle.trim() === "" ? " " : character.subtitle}
                </Typography>
            </CardContent>
        </CardActionArea>
    </Card>
);

/** Every character, where new ones are created, suggested or imported by picking or dropping cards. */
export const CharacterList: React.FunctionComponent = () => {
    const db = useDb("character", "characterLorebook", "greeting", "image", "loreEntry", "lorebook");
    const [, navigate] = useLocation();
    const [importError, setImportError] = useState<string | undefined>(undefined);
    // Coming back from a character opened here, the search is as it was left.
    const [input, setInput] = useState(useHistoryState<CharacterListState | null>()?.search ?? "");
    const searchText = useDeferredValue(input.trim().toLowerCase());
    const {t} = useTranslation();

    const allCharacters = db.findAll(db.query.selectFrom("character").selectAll().orderBy("name"));
    const characters = allCharacters.filter(
        character =>
            character.name.toLowerCase().includes(searchText) || character.subtitle.toLowerCase().includes(searchText)
    );

    /**
     * Imports the cards and opens the last one. A bad file stops there, with the ones before it already imported. The
     * images the greetings link to are downloaded afterwards, the greetings show up with them as they arrive.
     */
    const importCards = (files: {name: string; data: Uint8Array}[]) => {
        setImportError(undefined);
        const ids: string[] = [];
        try {
            for (const file of files) {
                try {
                    ids.push(importCharacterCard(db, file.data, file.name));
                } catch (error) {
                    throw new Error(`${file.name}: ${errorMessage(error)}`, {cause: error});
                }
            }
        } catch (error) {
            setImportError(errorMessage(error));
        }
        for (const id of ids) {
            void fetchGreetingImages(db, id);
        }
        const lastId = ids.at(-1);
        if (lastId && files.length === 1) {
            navigate(`/characters/${lastId}`);
        }
    };

    const importCard = async () => {
        const files = await window.files.openFiles({
            title: t("characters.importCards"),
            filters: [{name: t("characters.cardFileFilter"), extensions: ["png", "json"]}]
        });
        if (files.length > 0) {
            importCards(files);
        }
    };

    return (
        <FileDropArea hint={t("characters.dropHint")} onFiles={importCards} data-testid="characters-page">
            <PageHeader title={t("characters.title")} variant="h3">
                {allCharacters.length > 0 && (
                    <SearchField
                        value={input}
                        onChange={setInput}
                        placeholder={t("characters.search")}
                        autoFocus
                        testId="character-search"
                    />
                )}
                <DropdownButton
                    label={t("characters.add")}
                    startIcon={<PlusIcon />}
                    align="end"
                    data-testid="add-character"
                >
                    <MenuItem href="/characters/new" data-testid="new-character">
                        {t("characters.new")}
                    </MenuItem>
                    <MenuItem href="/characters/suggest" data-testid="suggest-character">
                        {t("characters.suggest")}
                    </MenuItem>
                    <MenuItem onClick={() => void importCard()} data-testid="import-character">
                        {t("characters.importCards")}
                    </MenuItem>
                </DropdownButton>
            </PageHeader>
            {importError && (
                <Alert severity="error" onClose={() => setImportError(undefined)} data-testid="import-error">
                    {importError}
                </Alert>
            )}
            {allCharacters.length === 0 && <EmptyState>{t("characters.empty")}</EmptyState>}
            {allCharacters.length > 0 && characters.length === 0 && <EmptyState>{t("characters.noMatch")}</EmptyState>}
            {characters.length > 0 && (
                <ScrollArea padding={2} data-testid="character-list">
                    <Box
                        sx={{
                            display: "grid",
                            gridTemplateColumns: `repeat(auto-fill, minmax(${cardWidth}px, 1fr))`,
                            gap: 2
                        }}
                    >
                        {characters.map(character => (
                            <CharacterCard
                                key={character.id}
                                character={character}
                                hrefState={
                                    {
                                        backTo: "/",
                                        backState: {search: input} satisfies CharacterListState
                                    } satisfies CharacterPageState
                                }
                            />
                        ))}
                    </Box>
                </ScrollArea>
            )}
        </FileDropArea>
    );
};
