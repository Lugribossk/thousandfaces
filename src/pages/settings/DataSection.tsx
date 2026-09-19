import {Alert, Button, Divider, MenuItem, Stack, Typography} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";

import {configureLogging, getLogger} from "../../app/logging.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {DatabaseBackupIcon, FolderOpenIcon} from "../../ui/icons/Icons.tsx";

const isProduction = process.env.NODE_ENV === "production";
const log = getLogger("db");

export const DataSection: React.FunctionComponent = () => {
    const db = useDb("setting");
    const {t} = useTranslation();
    const [backingUp, setBackingUp] = useState(false);
    const [error, setError] = useState<string>();
    const [backedUp, setBackedUp] = useState(false);
    const {logLevel} = db.findUnique(db.query.selectFrom("setting").select("logLevel"));

    const openDataFolder = async () => {
        setError(undefined);
        try {
            await window.files.openDataFolder();
        } catch (failure) {
            setError(errorMessage(failure));
        }
    };

    const backUp = async () => {
        setError(undefined);
        setBackedUp(false);
        try {
            const filePath = await window.files.pickSavePath({
                title: t("settings.data.backupDialogTitle"),
                filters: [{name: t("settings.data.fileFilter"), extensions: ["sqlite"]}],
                defaultName: `thousandfaces-${new Date().toISOString().slice(0, 10)}.sqlite`
            });
            if (!filePath) {
                return;
            }
            setBackingUp(true);
            // The copy blocks the renderer, so the button gets a frame to show it is busy first.
            await new Promise(resolve => setTimeout(resolve));
            const started = performance.now();
            // A consistent, compacted copy that includes what is still in the WAL, unlike a copy of the file itself.
            db.sqlite.execute("VACUUM INTO ?", [filePath]);
            log.info("Backed up the database in {durationMs} ms", {
                durationMs: Math.round(performance.now() - started)
            });
            setBackedUp(true);
        } catch (failure) {
            setError(errorMessage(failure));
        } finally {
            setBackingUp(false);
        }
    };

    return (
        <>
            <PageHeader title={t("settings.data.title")} variant="h3" />
            {error && (
                <Alert severity="error" square onClose={() => setError(undefined)} data-testid="data-error">
                    {error}
                </Alert>
            )}
            {backedUp && (
                <Alert severity="success" square onClose={() => setBackedUp(false)} data-testid="backup-done">
                    {t("settings.data.backedUp")}
                </Alert>
            )}
            <ScrollArea spacing={3} padding={3}>
                <Stack spacing={2}>
                    <Typography variant="h6">{t("settings.data.databaseTitle")}</Typography>
                    <Typography color="text.secondary">{t("settings.data.databaseHint")}</Typography>
                    <Button
                        variant="outlined"
                        startIcon={<FolderOpenIcon />}
                        onClick={() => void openDataFolder()}
                        sx={{alignSelf: "flex-start"}}
                        data-testid="open-data-folder"
                    >
                        {t("settings.data.openFolder")}
                    </Button>
                    <Typography color="text.secondary">{t("settings.data.backupHint")}</Typography>
                    <Button
                        variant="outlined"
                        startIcon={<DatabaseBackupIcon />}
                        onClick={() => void backUp()}
                        loading={backingUp}
                        sx={{alignSelf: "flex-start"}}
                        data-testid="backup"
                    >
                        {t("settings.data.backup")}
                    </Button>
                </Stack>
                <Divider />
                <Stack spacing={2}>
                    <Typography variant="h6">{t("settings.data.logLevelTitle")}</Typography>
                    <Typography color="text.secondary">{t("settings.data.logLevelHint")}</Typography>
                    <Select
                        label={t("settings.data.logLevel")}
                        value={logLevel}
                        onChange={level => {
                            db.run(db.query.updateTable("setting").set({logLevel: level}).where("id", "=", 1));
                            configureLogging(level);
                        }}
                        sx={{minWidth: 320, alignSelf: "flex-start"}}
                        testId="log-level"
                    >
                        <MenuItem value="off">{t("settings.data.logLevelOff")}</MenuItem>
                        <MenuItem value="warning">{t("settings.data.logLevelWarning")}</MenuItem>
                        {!isProduction && <MenuItem value="info">{t("settings.data.logLevelInfo")}</MenuItem>}
                        <MenuItem value="debug">{t("settings.data.logLevelDebug")}</MenuItem>
                        <MenuItem value="trace">{t("settings.data.logLevelTrace")}</MenuItem>
                    </Select>
                </Stack>
                <Divider />
                <Stack spacing={2}>
                    <Typography variant="h6">{t("settings.data.privacyTitle")}</Typography>
                    <Typography color="text.secondary">{t("settings.data.privacyHint")}</Typography>
                </Stack>
            </ScrollArea>
        </>
    );
};
