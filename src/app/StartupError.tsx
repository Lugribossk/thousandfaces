import {Alert, AlertTitle, Button, Stack, Typography} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";

import {errorMessage} from "../data/errors.ts";
import {DatabaseTooNewError, MigrationError} from "../db/Database.ts";
import {DatabaseOpenError} from "../electron/sqliteWrapper.ts";
import {FolderOpenIcon} from "../ui/icons/Icons.tsx";

const explanationKey = (error: unknown) => {
    if (error instanceof DatabaseOpenError) {
        return "startup.openFailed";
    }
    if (error instanceof DatabaseTooNewError) {
        return "startup.tooNew";
    }
    if (error instanceof MigrationError) {
        return "startup.updateFailed";
    }
    return "startup.failed";
};

/**
 * Shown in place of the app when it cannot start: what went wrong in plain words, the error itself for the details,
 * and the data folder, where the database and its backups are.
 */
export const StartupError: React.FunctionComponent<{error: unknown}> = ({error}) => {
    const {t} = useTranslation();
    const [folderError, setFolderError] = useState<string>();

    const openDataFolder = async () => {
        setFolderError(undefined);
        try {
            await window.files.openDataFolder();
        } catch (failure) {
            setFolderError(errorMessage(failure));
        }
    };

    return (
        <Stack spacing={2} sx={{p: 2}}>
            <Alert severity="error" data-testid="startup-error">
                <AlertTitle>{t("startup.title")}</AlertTitle>
                <Typography variant="body2">{t(explanationKey(error))}</Typography>
                {/* The names of migrations from a newer version would mean nothing to the user. */}
                {!(error instanceof DatabaseTooNewError) && (
                    <Typography variant="body2" sx={{mt: 1}} data-testid="startup-error-detail">
                        {errorMessage(error)}
                    </Typography>
                )}
            </Alert>
            {/* Missing when the preload itself failed. */}
            {"files" in window && (
                <Button
                    variant="outlined"
                    startIcon={<FolderOpenIcon />}
                    onClick={() => void openDataFolder()}
                    sx={{alignSelf: "flex-start"}}
                    data-testid="open-data-folder"
                >
                    {t("settings.data.openFolder")}
                </Button>
            )}
            {folderError && <Alert severity="error">{folderError}</Alert>}
        </Stack>
    );
};
