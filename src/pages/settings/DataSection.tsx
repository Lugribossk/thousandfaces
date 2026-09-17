import {Alert, Button, Typography} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";

import {getLogger} from "../../app/logging.ts";
import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DatabaseBackupIcon} from "../../ui/icons/Icons.tsx";

const log = getLogger("db");

export const DataSection: React.FunctionComponent = () => {
    const db = useDb();
    const {t} = useTranslation();
    const [backingUp, setBackingUp] = useState(false);
    const [error, setError] = useState<string>();
    const [backedUp, setBackedUp] = useState(false);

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
                <Alert severity="error" square onClose={() => setError(undefined)} data-testid="backup-error">
                    {error}
                </Alert>
            )}
            {backedUp && (
                <Alert severity="success" square onClose={() => setBackedUp(false)} data-testid="backup-done">
                    {t("settings.data.backedUp")}
                </Alert>
            )}
            <ScrollArea spacing={2} padding={3}>
                <Typography variant="h6">{t("settings.data.backupTitle")}</Typography>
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
            </ScrollArea>
        </>
    );
};
