import {Alert, Button, Card, CardContent, IconButton, MenuItem, Radio, Stack, Tooltip} from "@mui/material";
import type {TFunction} from "i18next";
import type {Selectable} from "kysely";
import React, {useEffect, useState} from "react";
import {useTranslation} from "react-i18next";

import {errorMessage} from "../../data/errors.ts";
import type {Connection} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {hostedModels, localServer, providerInfo} from "../../llm/connections.ts";
import {modelTiers} from "../../llm/llamacppSetup.ts";
import type {LocalModel} from "../../llm/localServer.ts";
import {useActiveTtsStore} from "../../llm/tts/useActiveTts.ts";
import {useTts} from "../../llm/tts/useTts.ts";
import {useManagedServerStore} from "../../llm/useManagedServer.ts";
import {CardHeader} from "../../ui/CardHeader.tsx";
import {Checkbox} from "../../ui/form/Checkbox.tsx";
import {FieldRow} from "../../ui/form/FieldRow.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {PlayIcon, Trash2Icon} from "../../ui/icons/Icons.tsx";
import {useRequestSignal} from "../../ui/useRequestSignal.ts";
import {VolumeControl} from "../VolumeControl.tsx";

import {ApiKeyField} from "./ApiKeyField.tsx";
import {ManagedServerStatus} from "./ManagedServerStatus.tsx";
import {ModelPicker} from "./ModelPicker.tsx";
import {providerName} from "./providerName.ts";

const probeDelayMs = 500;

/** Asks the connection's local server what it offers, a moment after the URL last changed since typing saves as it goes. */
const useLocalModels = (connection: Selectable<Connection>): LocalModel[] => {
    const [offered, setOffered] = useState<LocalModel[]>([]);
    const {provider, baseUrl} = connection;
    // Only where a model has to be picked; a single-model server has nothing to offer the card.
    const picksModel = providerInfo[provider]?.fields.includes("model") ?? false;
    const probe = localServer(provider)?.probe;
    useEffect(() => {
        if (!probe || !picksModel || !baseUrl) {
            // Clearing what an earlier URL offered is part of syncing with the server, not derivable during render.
            // oxlint-disable-next-line react/set-state-in-effect
            setOffered([]);
            return;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => {
            probe(baseUrl, controller.signal).then(setOffered, () => {
                if (!controller.signal.aborted) {
                    setOffered([]);
                }
            });
        }, probeDelayMs);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [probe, picksModel, baseUrl]);
    return offered;
};

/**
 * The voice name, saved trimmed on every change. The field keeps its own text so that a space being typed is not trimmed
 * away before the next word comes.
 */
const VoiceNameField: React.FunctionComponent<{voice: string | null; onChange: (voice: string | null) => void}> = ({
    voice,
    onChange
}) => {
    const [text, setText] = useState(voice ?? "");
    const {t} = useTranslation();
    const change = (value: string) => {
        setText(value);
        onChange(value.trim() || null);
    };
    return (
        <TextField
            label={t("settings.connections.voice")}
            placeholder="alloy"
            value={text}
            onChange={change}
            fullWidth
            testId="connection-voice"
        />
    );
};

/** Plays the test phrase through the connection as it is saved, so a changed voice or model can be heard right away. */
const SpeechTest: React.FunctionComponent<{connection: Selectable<Connection>}> = ({connection}) => {
    const activeTts = useActiveTtsStore();
    const tts = useTts();
    const signal = useRequestSignal();
    const [speaking, setSpeaking] = useState(false);
    const [error, setError] = useState<string | undefined>(undefined);
    const {t} = useTranslation();

    const speak = async () => {
        setSpeaking(true);
        setError(undefined);
        try {
            const wav = await activeTts.testConnection(connection, signal.start());
            const playback = tts.play(wav);
            await playback.scheduled;
            await playback.ended;
        } catch (cause) {
            setError(errorMessage(cause));
        } finally {
            setSpeaking(false);
        }
    };

    return (
        <Stack spacing={1}>
            <FieldRow>
                <Button
                    variant="outlined"
                    startIcon={<PlayIcon />}
                    onClick={() => void speak()}
                    loading={speaking}
                    sx={{flexShrink: 0}}
                    data-testid="speak-test"
                >
                    {t("speech.test")}
                </Button>
                <VolumeControl sx={{width: 240, px: 1}} />
            </FieldRow>
            {error && (
                <Alert severity="error" onClose={() => setError(undefined)} data-testid="speak-test-error">
                    {error}
                </Alert>
            )}
        </Stack>
    );
};

/** The user's own llama.cpp that the app runs, which can only be changed through main's file dialog. */
const ServerPathField: React.FunctionComponent<{
    serverPath: string | null;
    onChange: (serverPath: string) => void;
}> = ({serverPath, onChange}) => {
    const store = useManagedServerStore();
    const [error, setError] = useState<string>();
    const {t} = useTranslation();
    const pick = async () => {
        setError(undefined);
        try {
            const server = await store.pickExternal();
            if (server) {
                onChange(server.path);
            }
        } catch (cause) {
            setError(errorMessage(cause));
        }
    };
    return (
        <Stack spacing={1}>
            <FieldRow>
                <TextField
                    label={t("settings.connections.serverPath")}
                    value={serverPath ?? ""}
                    onChange={() => undefined}
                    slotProps={{input: {readOnly: true}}}
                    fullWidth
                    testId="server-path"
                />
                <Button variant="outlined" onClick={() => void pick()} sx={{flexShrink: 0}} data-testid="pick-server">
                    {t("settings.connections.changeServer")}
                </Button>
            </FieldRow>
            {error && (
                <Alert severity="error" onClose={() => setError(undefined)}>
                    {error}
                </Alert>
            )}
        </Stack>
    );
};

/** The provider, and for a local server who starts it, since that decides whether the app has anything to do with it. */
const runBy = (connection: Selectable<Connection>, t: TFunction): string => {
    const provider = providerName(connection.provider, t);
    if (connection.managed) {
        return t("settings.connections.runByApp", {provider});
    }
    if (localServer(connection.provider)) {
        return t("settings.connections.runByUser", {provider});
    }
    return provider;
};

/** Edits a connection in place, with the radio that makes it the one conversations use for its type. */
export const ConnectionCard: React.FunctionComponent<{connection: Selectable<Connection>; active: boolean}> = ({
    connection,
    active
}) => {
    const db = useDb("connection", "setting");
    const fields = providerInfo[connection.provider]?.fields ?? [];
    const models = hostedModels(connection.provider);
    const server = localServer(connection.provider);
    const serverModels = useLocalModels(connection);
    const {t} = useTranslation();
    const speech = connection.type === "tts";
    const managed = !!connection.managed;

    const update = (values: Partial<Selectable<Connection>>) =>
        db.run(db.query.updateTable("connection").set(values).where("id", "=", connection.id));
    const activate = () =>
        db.run(
            db.query
                .updateTable("setting")
                .set(speech ? {activeTtsConnectionId: connection.id} : {activeConnectionId: connection.id})
                .where("id", "=", 1)
        );

    // A model the server no longer lists stays pickable, so the select never shows the row's value as blank.
    const modelNames = serverModels.map(model => model.alias ?? model.id);
    if (connection.model && !modelNames.includes(connection.model)) {
        modelNames.unshift(connection.model);
    }

    return (
        <Card data-testid="connection">
            <CardHeader
                title={connection.name}
                subheader={runBy(connection, t)}
                avatar={
                    <Tooltip
                        title={speech ? t("settings.connections.activateSpeech") : t("settings.connections.activate")}
                    >
                        <Radio
                            checked={active}
                            onChange={activate}
                            slotProps={{input: {"data-testid": "activate-connection"} as object}}
                        />
                    </Tooltip>
                }
                action={
                    <Tooltip title={t("settings.connections.delete")}>
                        <IconButton
                            onClick={() => db.run(db.query.deleteFrom("connection").where("id", "=", connection.id))}
                            data-testid="delete-connection"
                        >
                            <Trash2Icon />
                        </IconButton>
                    </Tooltip>
                }
            />
            <CardContent>
                <Stack spacing={2}>
                    <TextField
                        label={t("common.name")}
                        value={connection.name}
                        onChange={name => update({name})}
                        fullWidth
                    />
                    {connection.managed === "external" && (
                        <ServerPathField
                            serverPath={connection.serverPath}
                            onChange={serverPath => update({serverPath})}
                        />
                    )}
                    {managed && (
                        <>
                            <Select
                                label={t("setup.llamacpp.graphicsMemory")}
                                value={connection.modelTier ?? ""}
                                onChange={modelTier => update({modelTier: modelTier || null})}
                                testId="model-tier"
                            >
                                {modelTiers.map(tier => (
                                    <MenuItem key={tier.id} value={tier.id}>
                                        {`${tier.label}: ${tier.note}`}
                                    </MenuItem>
                                ))}
                            </Select>
                            <ManagedServerStatus active={active} serverPath={connection.serverPath ?? undefined} />
                        </>
                    )}
                    {fields.includes("baseUrl") && !managed && (
                        <TextField
                            label={t("settings.connections.serverUrl")}
                            placeholder={server?.defaultUrls[0]}
                            value={connection.baseUrl ?? ""}
                            onChange={baseUrl => update({baseUrl: baseUrl || null})}
                            fullWidth
                        />
                    )}
                    {fields.includes("model") && !models && !server && (
                        <TextField
                            label={t("settings.connections.model")}
                            value={connection.model ?? ""}
                            onChange={model => update({model: model || null})}
                            fullWidth
                            testId="connection-model"
                        />
                    )}
                    {fields.includes("model") && !models && server && !managed && (
                        <Select
                            label={t("settings.connections.model")}
                            value={connection.model ?? ""}
                            onChange={model => update({model: model || null})}
                            testId="connection-model"
                        >
                            {/* Right for a single-model server; a router needs one of its models named. */}
                            <MenuItem value="">{t("settings.connections.serverModel")}</MenuItem>
                            {modelNames.map(name => (
                                <MenuItem key={name} value={name}>
                                    {name}
                                </MenuItem>
                            ))}
                        </Select>
                    )}
                    {fields.includes("model") && models && (
                        <ModelPicker
                            models={models}
                            value={connection.model ?? ""}
                            onChange={model => update({model: model || null})}
                            testId="connection-model"
                        />
                    )}
                    {fields.includes("apiKey") && (
                        <ApiKeyField stored={connection.apiKey} onChange={apiKey => update({apiKey})} />
                    )}
                    {fields.includes("voice") && (
                        <VoiceNameField voice={connection.voice} onChange={voice => update({voice})} />
                    )}
                    {fields.includes("thinking") && (
                        <Checkbox
                            label={t("settings.connections.thinking")}
                            value={connection.thinking === 1}
                            onChange={thinking => update({thinking: thinking ? 1 : 0})}
                            testId="connection-thinking"
                        />
                    )}
                    {fields.includes("vision") && (
                        <Checkbox
                            label={t("settings.connections.vision")}
                            value={connection.vision === 1}
                            onChange={vision => update({vision: vision ? 1 : 0})}
                            testId="connection-vision"
                        />
                    )}
                    {speech && <SpeechTest connection={connection} />}
                </Stack>
            </CardContent>
        </Card>
    );
};
