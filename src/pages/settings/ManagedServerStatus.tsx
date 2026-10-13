import {Alert, Button, LinearProgress, Stack, Typography} from "@mui/material";
import React from "react";
import {useTranslation} from "react-i18next";

import {useManagedServer, useManagedServerStore} from "../../llm/useManagedServer.ts";

/** A size in megabytes or gigabytes, the way download sizes are usually given. */
export const formatSize = (bytes: number, language: string): string => {
    const gigabytes = bytes >= 1e9;
    return new Intl.NumberFormat(language, {
        style: "unit",
        unit: gigabytes ? "gigabyte" : "megabyte",
        maximumFractionDigits: gigabytes ? 1 : 0
    }).format(bytes / (gigabytes ? 1e9 : 1e6));
};

/** The server's output, where llama.cpp shows the download progress and says why it stopped. */
const Output: React.FunctionComponent<{lines: string[]}> = ({lines}) => {
    if (lines.length === 0) {
        return null;
    }
    return (
        <Typography
            component="pre"
            variant="caption"
            // The bare monospace keyword is Courier New on Windows.
            sx={{
                fontFamily: '"Cascadia Mono", Consolas, Menlo, monospace',
                whiteSpace: "pre-wrap",
                wordBreak: "break-all",
                m: 0
            }}
            data-testid="server-output"
        >
            {lines.join("\n")}
        </Typography>
    );
};

/**
 * What the llama.cpp that the app runs is doing: installing, starting, running or stopped, with what it last printed.
 * It only runs for the active connection, so `active` says whether what it does is about this one. `serverPath` is the
 * user's own install to run, which has nothing to install.
 */
export const ManagedServerStatus: React.FunctionComponent<{active: boolean; serverPath?: string}> = ({
    active,
    serverPath
}) => {
    const store = useManagedServerStore();
    const {state, ready} = useManagedServer();
    const {t, i18n} = useTranslation();
    if (!state) {
        return null;
    }

    if (state.installing && !serverPath) {
        const {step, doneBytes, totalBytes} = state.installing;
        return (
            <Stack spacing={1} data-testid="server-status">
                <Typography color="text.secondary">
                    {step === "download" &&
                        t("settings.connections.managed.downloading", {
                            done: formatSize(doneBytes, i18n.language),
                            total: formatSize(totalBytes, i18n.language)
                        })}
                    {step === "unpack" && t("settings.connections.managed.unpacking")}
                </Typography>
                {step === "download" && (
                    <LinearProgress variant="determinate" value={(doneBytes / Math.max(totalBytes, 1)) * 100} />
                )}
                {step === "unpack" && <LinearProgress />}
            </Stack>
        );
    }

    if (!state.installed && !serverPath) {
        return (
            <Stack spacing={1} data-testid="server-status">
                {state.installError && <Alert severity="error">{state.installError}</Alert>}
                <Alert
                    severity="warning"
                    action={
                        <Button
                            color="inherit"
                            size="small"
                            onClick={() => void store.install().catch(() => undefined)}
                        >
                            {t("settings.connections.managed.install")}
                        </Button>
                    }
                >
                    {t("settings.connections.managed.notInstalled")}
                </Alert>
            </Stack>
        );
    }

    // What runs belongs to the active connection, which may be another one the app manages.
    if (!active) {
        return (
            <Typography color="text.secondary" data-testid="server-status">
                {t("settings.connections.managed.idle")}
            </Typography>
        );
    }

    // The path is shown next to this already.
    if (state.running && ready && serverPath) {
        return (
            <Typography color="text.secondary" data-testid="server-status">
                {t("settings.connections.managed.runningExternal")}
            </Typography>
        );
    }

    if (state.running && ready && !serverPath) {
        return (
            <Typography color="text.secondary" data-testid="server-status">
                {t("settings.connections.managed.running", {
                    version: state.installed?.version,
                    backend: state.installed?.backend
                })}
            </Typography>
        );
    }

    if (state.running) {
        return (
            <Stack spacing={1} data-testid="server-status">
                <Typography color="text.secondary">{t("settings.connections.managed.starting")}</Typography>
                <LinearProgress />
                {state.modelDownloadBytes !== undefined && (
                    <Typography color="text.secondary" data-testid="model-download">
                        {t("settings.connections.managed.modelDownload", {
                            size: formatSize(state.modelDownloadBytes, i18n.language)
                        })}
                    </Typography>
                )}
                {state.modelDownloadBytes === undefined && <Output lines={state.output.slice(-1)} />}
            </Stack>
        );
    }

    if (state.startError) {
        return (
            <Alert
                severity="error"
                action={
                    <Button color="inherit" size="small" onClick={() => store.start()}>
                        {t("settings.connections.managed.start")}
                    </Button>
                }
                data-testid="server-status"
            >
                {state.startError}
            </Alert>
        );
    }

    if (state.exitCode !== undefined) {
        return (
            <Stack spacing={1} data-testid="server-status">
                <Alert
                    severity="error"
                    action={
                        <Button color="inherit" size="small" onClick={() => store.start()}>
                            {t("settings.connections.managed.start")}
                        </Button>
                    }
                >
                    {t("settings.connections.managed.exited", {code: state.exitCode ?? "-"})}
                </Alert>
                <Output lines={state.output.slice(-8)} />
            </Stack>
        );
    }

    return (
        <Stack direction="row" spacing={1} sx={{alignItems: "center"}} data-testid="server-status">
            <Typography color="text.secondary" sx={{flexGrow: 1}}>
                {t("settings.connections.managed.stopped")}
            </Typography>
            <Button size="small" onClick={() => store.start()}>
                {t("settings.connections.managed.start")}
            </Button>
        </Stack>
    );
};
