import {
    Alert,
    Box,
    Button,
    Card,
    CardContent,
    Divider,
    IconButton,
    MenuItem,
    Stack,
    Tooltip,
    Typography
} from "@mui/material";
import type {Selectable, Updateable} from "kysely";
import {useState} from "react";
import {useParams} from "wouter";

import {importLorebook, parseLorebook} from "../../characters/lorebook.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/DatabaseProvider.ts";
import type {LoreEntry, Lorebook} from "../../db/schema.ts";
import {CardHeader} from "../../ui/CardHeader.tsx";
import {EmptyState} from "../../ui/EmptyState.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {Checkbox} from "../../ui/form/Checkbox.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {PlusIcon, Trash2Icon} from "../../ui/icons/Icons.tsx";

const logicLabels = {
    and_any: "and any of",
    and_all: "and all of",
    not_any: "and none of",
    not_all: "and not all of"
} satisfies Record<Selectable<LoreEntry>["selectiveLogic"], string>;

/**
 * Keywords typed as a comma-separated line. The text being typed is kept locally, since the saved array would lose a
 * trailing comma or space on every keystroke.
 */
const KeysField = ({
    label,
    keys,
    onChange,
    testId
}: {
    label: string;
    keys: string[];
    onChange: (keys: string[]) => void;
    testId: string;
}) => {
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

const LoreEntryEditor = ({entry}: {entry: Selectable<LoreEntry>}) => {
    const db = useDb("loreEntry");
    const update = (values: Updateable<LoreEntry>) =>
        db.run(db.query.updateTable("loreEntry").set(values).where("id", "=", entry.id));

    return (
        <Stack spacing={1.5} data-testid="lore-entry">
            <Stack direction="row" spacing={1} sx={{alignItems: "flex-start"}}>
                <TextField
                    label="Title"
                    value={entry.comment}
                    onChange={comment => update({comment})}
                    sx={{flexGrow: 1}}
                    testId="lore-entry-title"
                />
                <Checkbox label="Always" value={entry.constant === 1} onChange={on => update({constant: on ? 1 : 0})} />
                <Checkbox label="Enabled" value={entry.enabled === 1} onChange={on => update({enabled: on ? 1 : 0})} />
                <Tooltip title="Delete entry">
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
                    label="Keywords"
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
                    {Object.entries(logicLabels).map(([value, label]) => (
                        <MenuItem key={value} value={value}>
                            {label}
                        </MenuItem>
                    ))}
                </Select>
                <KeysField
                    label="Secondary keywords"
                    keys={entry.secondaryKeys}
                    onChange={secondaryKeys => update({secondaryKeys: JSON.stringify(secondaryKeys)})}
                    testId="lore-entry-secondary-keys"
                />
            </Stack>
            <TextField
                label="Content"
                helperText="Sent when a keyword appears in the recent messages, or always when so marked. {{char}} and {{user}} stand for the names."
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

const LorebookCard = ({lorebook}: {lorebook: Selectable<Lorebook>}) => {
    const db = useDb("loreEntry", "lorebook");
    const entries = db.findAll(
        db.query
            .selectFrom("loreEntry")
            .selectAll()
            .where("lorebookId", "=", lorebook.id)
            .orderBy("order")
            .orderBy("createdAt")
    );

    return (
        <Card data-testid="lorebook">
            <CardHeader
                title={lorebook.name}
                subheader={`${entries.length} ${entries.length === 1 ? "entry" : "entries"}`}
                action={
                    // There is no other place to reach a book yet, so removing it from the character deletes it.
                    <Tooltip title="Delete lorebook">
                        <IconButton
                            onClick={() => db.run(db.query.deleteFrom("lorebook").where("id", "=", lorebook.id))}
                            data-testid="delete-lorebook"
                        >
                            <Trash2Icon />
                        </IconButton>
                    </Tooltip>
                }
            />
            <CardContent>
                <Stack spacing={2}>
                    <TextField
                        label="Name"
                        value={lorebook.name}
                        onChange={name =>
                            db.run(db.query.updateTable("lorebook").set({name}).where("id", "=", lorebook.id))
                        }
                        fullWidth
                        testId="lorebook-name"
                    />
                    {entries.map(entry => (
                        <Box key={entry.id}>
                            <Divider sx={{mb: 2}} />
                            <LoreEntryEditor entry={entry} />
                        </Box>
                    ))}
                    <Button
                        variant="text"
                        startIcon={<PlusIcon />}
                        onClick={() =>
                            db.run(
                                db.query
                                    .insertInto("loreEntry")
                                    .values({lorebookId: lorebook.id, keys: "[]", secondaryKeys: "[]"})
                            )
                        }
                        sx={{alignSelf: "flex-start"}}
                        data-testid="add-lore-entry"
                    >
                        Add entry
                    </Button>
                </Stack>
            </CardContent>
        </Card>
    );
};

/**
 * The lorebooks linked to a character with their entries, edited in place. Books only appear here for now; a page of
 * their own comes when they are shared between characters.
 */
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

    const addLorebook = () => {
        importLorebook(db, {name: `${character.name}'s lore`, description: "", raw: null, entries: []}, characterId);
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
                        <LorebookCard key={lorebook.id} lorebook={lorebook} />
                    ))}
                </ScrollArea>
            )}
        </Stack>
    );
};
