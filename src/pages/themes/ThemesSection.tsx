import {Alert, Button, Divider, IconButton, MenuItem, Stack, Tooltip, Typography} from "@mui/material";
import {useState} from "react";

import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/DatabaseProvider.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {FieldRow} from "../../ui/form/FieldRow.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {DownloadIcon, Trash2Icon, UploadIcon} from "../../ui/icons/Icons.tsx";
import {parseThemeFile} from "../../ui/theme/themeDefinition.ts";

import {ThemeShowcase} from "./ThemeShowcase.tsx";

/**
 * The settings category where themes are picked, imported and deleted, showing the theme on the custom components and
 * the common Mui ones so it can be judged by eye.
 */
export const ThemesSection = () => {
    const db = useDb("setting", "theme");
    const [importing, setImporting] = useState(false);
    const [fileError, setFileError] = useState<string | undefined>(undefined);

    const {themeId} = db.findUnique(db.query.selectFrom("setting").select("themeId"));
    const themes = db.findAll(db.query.selectFrom("theme").selectAll().orderBy("createdAt"));
    const activeTheme = themes.find(theme => theme.id === themeId) ?? themes[0];

    /** Deleting the theme in use moves the setting to the oldest remaining one, which is a built-in. */
    const deleteTheme = (id: string) => {
        using tx = db.transaction();
        db.run(db.query.deleteFrom("theme").where("id", "=", id));
        const next = themes.find(theme => theme.id !== id);
        db.run(
            db.query
                .updateTable("setting")
                .set({themeId: next?.id ?? null})
                .where("id", "=", 1)
        );
        tx.commit();
    };

    /**
     * Reads a theme file, checks it and puts it on. A theme of the same name is replaced rather than added again, so a
     * file can be edited and imported over and over while working on it. The built-in ones are off limits.
     */
    const importTheme = async () => {
        setImporting(true);
        setFileError(undefined);
        try {
            const file = await window.files.openFile({
                title: "Import a theme",
                filters: [{name: "Theme files", extensions: ["json"]}]
            });
            if (!file) {
                return;
            }
            const {name, ...definition} = parseThemeFile(JSON.parse(new TextDecoder().decode(file.data)));
            const existing = themes.find(theme => theme.name === name);
            if (existing?.builtin === 1) {
                throw new Error(`"${name}" is a built-in theme. Give the file another name.`);
            }
            using tx = db.transaction();
            let id: string;
            if (existing) {
                id = existing.id;
                db.run(
                    db.query
                        .updateTable("theme")
                        .set({definition: JSON.stringify(definition)})
                        .where("id", "=", id)
                );
            } else {
                ({id} = db.run(
                    db.query
                        .insertInto("theme")
                        .values({name, definition: JSON.stringify(definition)})
                        .returning("id")
                ));
            }
            db.run(db.query.updateTable("setting").set({themeId: id}).where("id", "=", 1));
            tx.commit();
        } catch (error) {
            setFileError(errorMessage(error));
        } finally {
            setImporting(false);
        }
    };

    /** Writes the theme in use as a file in the shape the import takes, so any theme is a starting point for a new one. */
    const exportTheme = async () => {
        if (!activeTheme) {
            return;
        }
        setFileError(undefined);
        try {
            const file = {$schema: "./theme.schema.json", name: activeTheme.name, ...activeTheme.definition};
            await window.files.saveFile({
                title: "Export the theme",
                filters: [{name: "Theme files", extensions: ["json"]}],
                defaultName: `${activeTheme.name.toLowerCase()}.json`,
                data: new TextEncoder().encode(`${JSON.stringify(file, null, 4)}\n`)
            });
        } catch (error) {
            setFileError(errorMessage(error));
        }
    };

    return (
        <>
            <PageHeader title="Themes" variant="h3" />
            {fileError && (
                <Alert severity="error" square onClose={() => setFileError(undefined)} data-testid="theme-file-error">
                    {fileError}
                </Alert>
            )}
            <ScrollArea spacing={3} padding={3}>
                <Stack spacing={2}>
                    <FieldRow>
                        <Select
                            label="Theme"
                            value={activeTheme?.id ?? ""}
                            onChange={id =>
                                db.run(db.query.updateTable("setting").set({themeId: id}).where("id", "=", 1))
                            }
                            sx={{minWidth: 200}}
                            testId="theme"
                        >
                            {themes.map(theme => (
                                <MenuItem key={theme.id} value={theme.id}>
                                    {theme.name}
                                </MenuItem>
                            ))}
                        </Select>
                        <Tooltip title="Import a theme from a JSON file, replacing one of the same name">
                            <Button
                                variant="outlined"
                                startIcon={<UploadIcon />}
                                onClick={() => void importTheme()}
                                loading={importing}
                                data-testid="import-theme"
                            >
                                Import
                            </Button>
                        </Tooltip>
                        <Tooltip title="Save the theme as a JSON file, to change and import under another name">
                            <Button
                                variant="outlined"
                                startIcon={<DownloadIcon />}
                                onClick={() => void exportTheme()}
                                data-testid="export-theme"
                            >
                                Export
                            </Button>
                        </Tooltip>
                        <Tooltip
                            title={
                                activeTheme?.builtin === 1 ? "Built-in themes cannot be deleted" : "Delete the theme"
                            }
                        >
                            <span>
                                <IconButton
                                    onClick={() => activeTheme && deleteTheme(activeTheme.id)}
                                    disabled={!activeTheme || activeTheme.builtin === 1}
                                    data-testid="delete-theme"
                                >
                                    <Trash2Icon />
                                </IconButton>
                            </span>
                        </Tooltip>
                    </FieldRow>
                    <Typography color="text.secondary" sx={{maxWidth: 720}}>
                        A theme is a JSON file that describes the colors and font to use. In the themes folder next to
                        the app there is a theme.schema.json file, which an editor can use to ensure the structure is
                        correct. See sepia.json in the same folder for an example.
                    </Typography>
                </Stack>
                <Divider />
                <ThemeShowcase />
            </ScrollArea>
        </>
    );
};
