import {Card, CardContent, IconButton, MenuItem, Radio, Stack, Tooltip} from "@mui/material";
import type {Selectable} from "kysely";
import {useEffect, useState} from "react";

import type {Connection} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {hostedModels, localServer, providerInfo, providerLabel} from "../../llm/connections.ts";
import type {LocalModel} from "../../llm/localServer.ts";
import {CardHeader} from "../../ui/CardHeader.tsx";
import {Checkbox} from "../../ui/form/Checkbox.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {Trash2Icon} from "../../ui/icons/Icons.tsx";

import {ModelPicker} from "./ModelPicker.tsx";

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
export const ConnectionCard = ({connection, active}: {connection: Selectable<Connection>; active: boolean}) => {
    const db = useDb("connection", "setting");
    const fields = providerInfo[connection.provider]?.fields ?? [];
    const models = hostedModels(connection.provider);
    const server = localServer(connection.provider);
    const serverModels = useLocalModels(connection);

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
                subheader={providerLabel(connection.provider)}
                avatar={
                    <Tooltip title="Use this connection for conversations">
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
                    <Tooltip title="Delete connection">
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
                    <TextField label="Name" value={connection.name} onChange={name => update({name})} fullWidth />
                    {fields.includes("baseUrl") && (
                        <TextField
                            label="Server URL"
                            placeholder={server?.defaultUrls[0]}
                            value={connection.baseUrl ?? ""}
                            onChange={baseUrl => update({baseUrl: baseUrl || null})}
                            fullWidth
                        />
                    )}
                    {fields.includes("model") && !models && !server && (
                        <TextField
                            label="Model"
                            value={connection.model ?? ""}
                            onChange={model => update({model: model || null})}
                            fullWidth
                            testId="connection-model"
                        />
                    )}
                    {fields.includes("model") && !models && server && (
                        <Select
                            label="Model"
                            value={connection.model ?? ""}
                            onChange={model => update({model: model || null})}
                            testId="connection-model"
                        >
                            {/* Right for a single-model server; a router needs one of its models named. */}
                            <MenuItem value="">Whatever the server has loaded</MenuItem>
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
                            label="API key"
                            value={connection.apiKey ?? ""}
                            onChange={apiKey => update({apiKey: apiKey || null})}
                            fullWidth
                        />
                    )}
                    {fields.includes("thinking") && (
                        <Checkbox
                            label="Let the model think before replying"
                            value={connection.thinking === 1}
                            onChange={thinking => update({thinking: thinking ? 1 : 0})}
                            testId="connection-thinking"
                        />
                    )}
                    {fields.includes("vision") && (
                        <Checkbox
                            label="The model can see images"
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
