import {
    Box,
    Button,
    IconButton,
    List,
    ListItemButton,
    ListItemText,
    MenuItem,
    Stack,
    Tooltip,
    Typography
} from "@mui/material";
import type {TFunction} from "i18next";
import type {Selectable, Updateable} from "kysely";
import React, {useDeferredValue, useState} from "react";
import {useTranslation} from "react-i18next";

import type {LoreEntry, Lorebook} from "../db/schema.ts";
import {useDb} from "../db/useDb.ts";
import {Checkbox} from "../ui/form/Checkbox.tsx";
import {SearchField} from "../ui/form/SearchField.tsx";
import {Select} from "../ui/form/Select.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {ChevronDownIcon, ChevronUpIcon, PlusIcon, Trash2Icon} from "../ui/icons/Icons.tsx";

const logics = [
    "and_any",
    "and_all",
    "not_any",
    "not_all"
] as const satisfies Selectable<LoreEntry>["selectiveLogic"][];

/**
 * Keywords typed as a comma-separated line. The text being typed is kept locally, since the saved array would lose a
 * trailing comma or space on every keystroke.
 */
const KeysField: React.FunctionComponent<{
    label: string;
    keys: string[];
    onChange: (keys: string[]) => void;
    testId: string;
}> = ({label, keys, onChange, testId}) => {
    const [draft, setDraft] = useState(keys.join(", "));
    return (
        <TextField
            label={label}
            value={draft}
            onChange={text => {
                setDraft(text);
                onChange(
                    text
                        .split(",")
                        .map(key => key.trim())
                        .filter(key => key !== "")
                );
            }}
            fullWidth
            testId={testId}
        />
    );
};

const LoreEntryEditor: React.FunctionComponent<{entry: Selectable<LoreEntry>}> = ({entry}) => {
    const db = useDb("loreEntry");
    const {t} = useTranslation();
    const update = (values: Updateable<LoreEntry>) =>
        db.run(db.query.updateTable("loreEntry").set(values).where("id", "=", entry.id));

    return (
        <Stack spacing={1.5} data-testid="lore-entry">
            <Stack direction="row" spacing={1} sx={{alignItems: "flex-start"}}>
                <TextField
                    label={t("lorebooks.entry.title")}
                    value={entry.comment}
                    onChange={comment => update({comment})}
                    sx={{flexGrow: 1}}
                    testId="lore-entry-title"
                />
                <Checkbox
                    label={t("lorebooks.entry.always")}
                    value={entry.constant === 1}
                    onChange={on => update({constant: on ? 1 : 0})}
                />
                <Checkbox
                    label={t("lorebooks.entry.enabled")}
                    value={entry.enabled === 1}
                    onChange={on => update({enabled: on ? 1 : 0})}
                />
                <Tooltip title={t("lorebooks.entry.delete")}>
                    <IconButton
                        onClick={() => db.run(db.query.deleteFrom("loreEntry").where("id", "=", entry.id))}
                        data-testid="delete-lore-entry"
                    >
                        <Trash2Icon />
                    </IconButton>
                </Tooltip>
            </Stack>
            <Stack direction="row" spacing={1} sx={{alignItems: "flex-start"}}>
                <KeysField
                    label={t("lorebooks.entry.keywords")}
                    keys={entry.keys}
                    onChange={keys => update({keys: JSON.stringify(keys)})}
                    testId="lore-entry-keys"
                />
                <Select
                    value={entry.selectiveLogic}
                    onChange={selectiveLogic => update({selectiveLogic})}
                    sx={{minWidth: 150, flexShrink: 0}}
                    testId="lore-entry-logic"
                >
                    {logics.map(value => (
                        <MenuItem key={value} value={value}>
                            {t(`lorebooks.entry.logic.${value}`)}
                        </MenuItem>
                    ))}
                </Select>
                <KeysField
                    label={t("lorebooks.entry.secondaryKeywords")}
                    keys={entry.secondaryKeys}
                    onChange={secondaryKeys => update({secondaryKeys: JSON.stringify(secondaryKeys)})}
                    testId="lore-entry-secondary-keys"
                />
            </Stack>
            <TextField
                label={t("lorebooks.entry.content")}
                helperText={t("lorebooks.entry.contentHelp")}
                value={entry.content}
                onChange={content => update({content})}
                multiline
                minRows={2}
                fullWidth
                testId="lore-entry-content"
            />
        </Stack>
    );
};

/** What an entry is about at a glance: the keywords, or that it is always sent. */
const entrySummary = (entry: Selectable<LoreEntry>, t: TFunction): string => {
    const parts: string[] = [];
    if (entry.constant === 1) {
        parts.push(t("lorebooks.entry.always"));
    } else if (entry.keys.length > 0) {
        parts.push(entry.keys.join(", "));
    } else {
        parts.push(t("lorebooks.entry.noKeywords"));
    }
    if (entry.enabled === 0) {
        parts.push(t("lorebooks.entry.disabled"));
    }
    return parts.join(" · ");
};

/** Whether the search text appears in the entry's title, keywords or content. */
const matches = (entry: Selectable<LoreEntry>, searchText: string): boolean =>
    [entry.comment, ...entry.keys, ...entry.secondaryKeys, entry.content].some(text =>
        text.toLowerCase().includes(searchText)
    );

/**
 * A lorebook's name and entries, edited in place. Only the entry that was clicked shows its fields: a book can have
 * hundreds of entries, and the five inputs of each take long enough to lay out that showing them all makes the page
 * take seconds to open. A search narrows the list down for the same reason.
 */
export const LorebookEditor: React.FunctionComponent<{lorebook: Selectable<Lorebook>}> = ({lorebook}) => {
    const db = useDb("loreEntry", "lorebook");
    const {t} = useTranslation();
    const [expandedId, setExpandedId] = useState<string | undefined>(undefined);
    const [search, setSearch] = useState("");
    const searchText = useDeferredValue(search.trim().toLowerCase());
    const allEntries = db.findAll(
        db.query
            .selectFrom("loreEntry")
            .selectAll()
            .where("lorebookId", "=", lorebook.id)
            .orderBy("order")
            .orderBy("createdAt")
    );
    const entries = searchText === "" ? allEntries : allEntries.filter(entry => matches(entry, searchText));

    const addEntry = () => {
        const {id} = db.run(
            db.query
                .insertInto("loreEntry")
                .values({lorebookId: lorebook.id, keys: "[]", secondaryKeys: "[]"})
                .returning("id")
        );
        setExpandedId(id);
    };

    return (
        <Stack spacing={2}>
            <Stack direction="row" spacing={1}>
                <TextField
                    label={t("common.name")}
                    value={lorebook.name}
                    onChange={name =>
                        db.run(db.query.updateTable("lorebook").set({name}).where("id", "=", lorebook.id))
                    }
                    sx={{flexGrow: 1}}
                    testId="lorebook-name"
                />
                {allEntries.length > 0 && (
                    <SearchField
                        value={search}
                        onChange={setSearch}
                        placeholder={t("lorebooks.entry.search")}
                        testId="lore-entry-search"
                    />
                )}
            </Stack>
            {allEntries.length > 0 && entries.length === 0 && (
                <Typography color="text.secondary">{t("lorebooks.entry.noMatch")}</Typography>
            )}
            {entries.length > 0 && (
                <List disablePadding sx={{borderTop: 1, borderColor: "divider"}}>
                    {entries.map(entry => {
                        const expanded = entry.id === expandedId;
                        return (
                            <Box key={entry.id} sx={{borderBottom: 1, borderColor: "divider"}}>
                                <ListItemButton
                                    onClick={() => setExpandedId(expanded ? undefined : entry.id)}
                                    data-testid="lore-entry-row"
                                >
                                    <ListItemText
                                        primary={
                                            entry.comment.trim() === "" ? t("lorebooks.entry.untitled") : entry.comment
                                        }
                                        secondary={entrySummary(entry, t)}
                                        slotProps={{primary: {noWrap: true}, secondary: {noWrap: true}}}
                                    />
                                    {expanded && <ChevronUpIcon />}
                                    {!expanded && <ChevronDownIcon />}
                                </ListItemButton>
                                {expanded && (
                                    <Box sx={{px: 2, pt: 1, pb: 2}}>
                                        <LoreEntryEditor entry={entry} />
                                    </Box>
                                )}
                            </Box>
                        );
                    })}
                </List>
            )}
            <Button
                variant="text"
                startIcon={<PlusIcon />}
                onClick={addEntry}
                sx={{alignSelf: "flex-start"}}
                data-testid="add-lore-entry"
            >
                {t("lorebooks.entry.add")}
            </Button>
        </Stack>
    );
};
