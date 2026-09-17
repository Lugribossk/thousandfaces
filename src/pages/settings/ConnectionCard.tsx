import {Card, CardContent, IconButton, MenuItem, Radio, Stack, Tooltip} from "@mui/material";
import type {Selectable} from "kysely";
import React, {useEffect, useState} from "react";
import {useTranslation} from "react-i18next";

import type {Connection} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {hostedModels, localServer, providerInfo} from "../../llm/connections.ts";
import type {LocalModel} from "../../llm/localServer.ts";
import {CardHeader} from "../../ui/CardHeader.tsx";
import {Checkbox} from "../../ui/form/Checkbox.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {Trash2Icon} from "../../ui/icons/Icons.tsx";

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

/** Edits a connection in place, with the radio that makes it the one conversations use. */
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

    const update = (values: Partial<Selectable<Connection>>) =>
        db.run(db.query.updateTable("connection").set(values).where("id", "=", connection.id));

    // A model the server no longer lists stays pickable, so the select never shows the row's value as blank.
    const modelNames = serverModels.map(model => model.alias ?? model.id);
    if (connection.model && !modelNames.includes(connection.model)) {
        modelNames.unshift(connection.model);
    }

    return (
        <Card data-testid="connection">
            <CardHeader
                title={connection.name}
                subheader={providerName(connection.provider, t)}
                avatar={
                    <Tooltip title={t("settings.connections.activate")}>
                        <Radio
                            checked={active}
                            onChange={() =>
                                db.run(
                                    db.query
                                        .updateTable("setting")
                                        .set({activeConnectionId: connection.id})
                                        .where("id", "=", 1)
                                )
                            }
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
                    {fields.includes("baseUrl") && (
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
                    {fields.includes("model") && !models && server && (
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
                        <TextField
                            label={t("settings.connections.apiKey")}
                            value={connection.apiKey ?? ""}
                            onChange={apiKey => update({apiKey: apiKey || null})}
                            type="password"
                            fullWidth
                        />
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
                </Stack>
            </CardContent>
        </Card>
    );
};
