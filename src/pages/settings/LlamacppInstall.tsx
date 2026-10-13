import {
    Alert,
    Button,
    CircularProgress,
    FormControlLabel,
    ListItemText,
    MenuItem,
    Radio,
    RadioGroup,
    Stack,
    Typography
} from "@mui/material";
import type {TFunction} from "i18next";
import React, {useEffect, useState} from "react";
import {useTranslation} from "react-i18next";

import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import type {ExternalServer, InstallPlan} from "../../electron/api.ts";
import {oldestTestedBuild} from "../../electron/servers/llamacppBuilds.ts";
import {managedBaseUrl, type ModelTier, modelTiers, tierForMemory} from "../../llm/llamacppSetup.ts";
import {useManagedServer, useManagedServerStore} from "../../llm/useManagedServer.ts";
import {Select} from "../../ui/form/Select.tsx";
import {ArrowLeftIcon} from "../../ui/icons/Icons.tsx";

import {formatSize, ManagedServerStatus} from "./ManagedServerStatus.tsx";

/** The choice for the app's own install, next to the paths of the user's. */
const appChoice = "app";

/** The user's own install, with the build and what it runs on. */
const describeExternal = (server: ExternalServer, t: TFunction): string => {
    if (server.backend) {
        return t("setup.install.external", {build: server.build, backend: server.backend});
    }
    return t("setup.install.externalCpu", {build: server.build});
};

/**
 * Adds a connection that the app runs llama.cpp for, with a model that fits the graphics card: the llama.cpp the app
 * installs in its data folder, or one the user already has. The connection becomes the active one, which is what starts
 * the server, and the server's progress is shown until it answers.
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
    /** Undefined while still looking. */
    const [externals, setExternals] = useState<ExternalServer[]>();
    const [error, setError] = useState<string>();
    const [pickedChoice, setPickedChoice] = useState<string>();
    const [pickedTierId, setPickedTierId] = useState("");
    const [busy, setBusy] = useState(false);
    /** The connection once it is added, after which the page follows the server starting. */
    const [connectionId, setConnectionId] = useState<string>();

    useEffect(() => {
        store.plan().then(setPlan, (cause: unknown) => setError(errorMessage(cause)));
        store.findExternal().then(setExternals, () => setExternals([]));
    }, [store]);

    const installed = state?.installed;
    const current = !!plan && installed?.version === plan.version && installed.backend === plan.backend;
    // The app's install when it has one, since that is the tested build, then what saves a download.
    const choice = pickedChoice ?? (current ? appChoice : (externals?.[0]?.path ?? appChoice));
    const external = externals?.find(server => server.path === choice);
    const memoryMiB = external?.graphicsMemoryMiB ?? plan?.graphicsMemoryMiB;
    const suggestedTier = memoryMiB ? tierForMemory(memoryMiB) : undefined;
    const tier: ModelTier | undefined = modelTiers.find(
        candidate => candidate.id === (pickedTierId || suggestedTier?.id)
    );
    const locked = busy || !!connectionId;

    const pick = async () => {
        setError(undefined);
        try {
            const server = await store.pickExternal();
            if (server) {
                setExternals(previous => [...(previous ?? []).filter(found => found.path !== server.path), server]);
                setPickedChoice(server.path);
            }
        } catch (cause) {
            setError(errorMessage(cause));
        }
    };

    const start = async () => {
        if (!tier) {
            return;
        }
        setBusy(true);
        setError(undefined);
        try {
            if (!external && !current) {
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
                    managed: external ? "external" : "installed",
                    serverPath: external?.path ?? null,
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
                disabled={locked}
                data-testid="setup-back"
            >
                {t("setup.install.title")}
            </Button>
            <Typography color="text.secondary">{t("setup.install.intro")}</Typography>

            <Stack spacing={0.5}>
                <Typography variant="h6">{t("setup.install.which")}</Typography>
                <RadioGroup value={choice} onChange={(_event, value) => setPickedChoice(value)} sx={{pl: 1}}>
                    {plan && (
                        <FormControlLabel
                            value={appChoice}
                            disabled={locked}
                            control={<Radio slotProps={{input: {"data-testid": "server-choice-app"} as object}} />}
                            label={
                                <ListItemText
                                    data-testid="install-plan"
                                    primary={
                                        current
                                            ? t("setup.install.installed", {
                                                  version: installed.version,
                                                  backend: installed.backend
                                              })
                                            : t(
                                                  plan.gpuName
                                                      ? "setup.install.downloadForGpu"
                                                      : "setup.install.download",
                                                  {
                                                      version: plan.version,
                                                      backend: plan.backend,
                                                      gpu: plan.gpuName,
                                                      size: formatSize(plan.bytes, i18n.language)
                                                  }
                                              )
                                    }
                                    secondary={t("setup.install.appFolder")}
                                />
                            }
                        />
                    )}
                    {externals?.map(server => (
                        <FormControlLabel
                            key={server.path}
                            value={server.path}
                            disabled={locked}
                            control={<Radio slotProps={{input: {"data-testid": "server-choice-external"} as object}} />}
                            label={<ListItemText primary={describeExternal(server, t)} secondary={server.path} />}
                        />
                    ))}
                </RadioGroup>
                {!externals && (
                    <Stack direction="row" spacing={1} sx={{alignItems: "center", pl: 2}}>
                        <CircularProgress size={16} />
                        <Typography color="text.secondary">{t("setup.install.searching")}</Typography>
                    </Stack>
                )}
                <Button
                    onClick={() => void pick()}
                    disabled={locked}
                    sx={{alignSelf: "flex-start"}}
                    data-testid="pick-server"
                >
                    {t("setup.install.pick")}
                </Button>
            </Stack>
            {external?.modelCacheDir && (
                <Typography color="text.secondary">
                    {t("setup.install.externalCache", {folder: external.modelCacheDir})}
                </Typography>
            )}
            {external?.build !== undefined && external.build < oldestTestedBuild && (
                <Alert severity="warning" data-testid="server-too-old">
                    {t("setup.install.externalOld", {build: oldestTestedBuild})}
                </Alert>
            )}

            <Typography color="text.secondary">{t("setup.install.modelBody")}</Typography>
            <Select
                label={t("setup.llamacpp.graphicsMemory")}
                placeholder={t("setup.llamacpp.pickSize")}
                value={tier?.id ?? ""}
                onChange={setPickedTierId}
                disabled={locked}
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
            {(busy || connectionId) && <ManagedServerStatus active={!!connectionId} serverPath={external?.path} />}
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
                    onClick={() => void start()}
                    loading={busy}
                    disabled={(!plan && !external) || !tier}
                    data-testid="install-start"
                >
                    {external || current ? t("setup.install.start") : t("setup.install.installAndStart")}
                </Button>
            )}
        </Stack>
    );
};
