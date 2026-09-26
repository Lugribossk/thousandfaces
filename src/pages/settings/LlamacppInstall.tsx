import {Alert, Button, MenuItem, Stack, Typography} from "@mui/material";
import React, {useEffect, useState} from "react";
import {useTranslation} from "react-i18next";

import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import type {InstallPlan} from "../../electron/api.ts";
import {managedBaseUrl, type ModelTier, modelTiers, tierForMemory} from "../../llm/llamacppSetup.ts";
import {useManagedServer, useManagedServerStore} from "../../llm/useManagedServer.ts";
import {Select} from "../../ui/form/Select.tsx";
import {ArrowLeftIcon} from "../../ui/icons/Icons.tsx";

import {formatSize, ManagedServerStatus} from "./ManagedServerStatus.tsx";

/**
 * Installs llama.cpp into the data folder and adds a connection that the app runs it for, with a model that fits the
 * graphics card. The connection becomes the active one, which is what starts the server, and the server's progress is
 * shown until it answers.
 */
export const LlamacppInstall: React.FunctionComponent<{
    onBack: () => void;
    onDone: (connectionId: string) => void;
}> = ({onBack, onDone}) => {
    const db = useDb("connection", "setting");
    const store = useManagedServerStore();
    const {state, ready} = useManagedServer();
    const {t, i18n} = useTranslation();
    const [plan, setPlan] = useState<InstallPlan>();
    const [error, setError] = useState<string>();
    const [tierId, setTierId] = useState("");
    const [busy, setBusy] = useState(false);
    /** The connection once it is added, after which the page follows the server starting. */
    const [connectionId, setConnectionId] = useState<string>();
    const tier: ModelTier | undefined = modelTiers.find(candidate => candidate.id === tierId);

    useEffect(() => {
        store.plan().then(
            found => {
                setPlan(found);
                const fitting = found.graphicsMemoryMiB && tierForMemory(found.graphicsMemoryMiB);
                if (fitting) {
                    setTierId(previous => previous || fitting.id);
                }
            },
            (cause: unknown) => setError(errorMessage(cause))
        );
    }, [store]);

    const installed = state?.installed;
    const current = !!plan && installed?.version === plan.version && installed.backend === plan.backend;

    const installAndStart = async () => {
        if (!tier) {
            return;
        }
        setBusy(true);
        setError(undefined);
        try {
            if (!current) {
                await store.install();
            }
            const id = crypto.randomUUID();
            using tx = db.transaction();
            db.run(
                db.query.insertInto("connection").values({
                    id,
                    name: "llama.cpp",
                    provider: "llamacpp",
                    baseUrl: managedBaseUrl,
                    managed: "installed",
                    modelTier: tier.id,
                    // Every tier is a Gemma 4, which can see images and think.
                    vision: 1,
                    thinking: 1
                })
            );
            // Made active even next to another connection, since only the active one's server runs.
            db.run(db.query.updateTable("setting").set({activeConnectionId: id}).where("id", "=", 1));
            tx.commit();
            setConnectionId(id);
        } catch (cause) {
            setError(errorMessage(cause));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Stack spacing={2} data-testid="llamacpp-install">
            <Button
                onClick={onBack}
                startIcon={<ArrowLeftIcon />}
                sx={{alignSelf: "flex-start"}}
                disabled={busy || !!connectionId}
                data-testid="setup-back"
            >
                {t("setup.install.title")}
            </Button>
            <Typography color="text.secondary">{t("setup.install.intro")}</Typography>

            {plan && (
                <Typography color="text.secondary" data-testid="install-plan">
                    {current && t("setup.install.installed", {version: installed.version, backend: installed.backend})}
                    {!current &&
                        t(plan.gpuName ? "setup.install.downloadForGpu" : "setup.install.download", {
                            version: plan.version,
                            backend: plan.backend,
                            gpu: plan.gpuName,
                            size: formatSize(plan.bytes, i18n.language)
                        })}
                </Typography>
            )}

            <Typography color="text.secondary">{t("setup.install.modelBody")}</Typography>
            <Select
                label={t("setup.llamacpp.graphicsMemory")}
                placeholder={t("setup.llamacpp.pickSize")}
                value={tierId}
                onChange={setTierId}
                disabled={busy || !!connectionId}
                testId="model-tier"
                sx={{alignSelf: "flex-start", minWidth: 220}}
            >
                {modelTiers.map(candidate => (
                    <MenuItem key={candidate.id} value={candidate.id}>
                        {candidate.label}
                    </MenuItem>
                ))}
            </Select>
            {tier && <Typography color="text.secondary">{tier.note}</Typography>}

            {error && (
                <Alert severity="error" data-testid="install-error">
                    {error}
                </Alert>
            )}
            {(busy || connectionId) && <ManagedServerStatus active={!!connectionId} />}
            {connectionId && ready && (
                <Alert
                    severity="success"
                    action={
                        <Button
                            color="success"
                            size="small"
                            onClick={() => onDone(connectionId)}
                            data-testid="install-done"
                        >
                            {t("setup.install.done")}
                        </Button>
                    }
                >
                    {t("setup.install.ready")}
                </Alert>
            )}
            {!connectionId && (
                <Button
                    variant="contained"
                    sx={{alignSelf: "flex-end"}}
                    onClick={() => void installAndStart()}
                    loading={busy}
                    disabled={!plan || !tier}
                    data-testid="install-start"
                >
                    {current ? t("setup.install.start") : t("setup.install.installAndStart")}
                </Button>
            )}
        </Stack>
    );
};
