import {CircularProgress, Stack, Typography} from "@mui/material";
import React from "react";
import {useTranslation} from "react-i18next";

import {isStarting} from "../llm/ManagedServerStore.ts";
import {useManagedServer} from "../llm/useManagedServer.ts";

import {formatSize} from "./settings/ManagedServerStatus.tsx";

/**
 * Says in the title bar that the llama.cpp the app runs is not ready yet, since no page can use the model until then.
 * It only runs for the active connection, so nothing else has to be checked.
 */
export const ServerStartingIndicator: React.FunctionComponent = () => {
    const server = useManagedServer();
    const {t, i18n} = useTranslation();
    if (!isStarting(server)) {
        return null;
    }
    const downloadedBytes = server.state?.modelDownloadBytes;

    return (
        <Stack direction="row" spacing={1} sx={{alignItems: "center", minWidth: 0}} data-testid="server-starting">
            <CircularProgress size={12} color="inherit" />
            <Typography variant="caption" noWrap>
                {downloadedBytes === undefined && t("settings.connections.managed.startingShort")}
                {downloadedBytes !== undefined &&
                    t("settings.connections.managed.modelDownload", {
                        size: formatSize(downloadedBytes, i18n.language)
                    })}
            </Typography>
        </Stack>
    );
};
