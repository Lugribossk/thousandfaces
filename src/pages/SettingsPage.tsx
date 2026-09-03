import type {Selectable} from "kysely";
import {useState} from "react";
import {useLocation} from "wouter";

import {useDb} from "../db/DatabaseProvider.ts";
import type {Connection, ModelProfile, Setting} from "../db/schema.ts";
import {type ConnectionProvider, providerInfo} from "../llm/connections.ts";
import {Box} from "../ui/Box.tsx";
import {Card, CardContent, CardHeader} from "../ui/Card.tsx";
import {Divider} from "../ui/Divider.tsx";
import {MenuItem} from "../ui/Menu.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {Stack} from "../ui/Stack.tsx";
import {Tooltip} from "../ui/Tooltip.tsx";
import {Typography} from "../ui/Typography.tsx";
import {Button} from "../ui/button/Button.tsx";
import {DropdownButton} from "../ui/button/DropdownButton.tsx";
import {IconButton} from "../ui/button/IconButton.tsx";
import {Checkbox} from "../ui/form/Checkbox.tsx";
import {Select} from "../ui/form/Select.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {ArrowLeftIcon, PlusIcon, Trash2Icon} from "../ui/icons/Icons.tsx";

const providers = Object.keys(providerInfo) as ConnectionProvider[];

const ConnectionCard = ({connection}: {connection: Selectable<Connection>}) => {
    const db = useDb("connection");
    const {label, fields} = providerInfo[connection.provider];

    const update = (values: Partial<Selectable<Connection>>) =>
        db.run(db.query.updateTable("connection").set(values).where("id", "=", connection.id));

    return (
        <Card testId="connection">
            <CardHeader
                title={connection.name}
                subheader={label}
                action={
                    <Tooltip title="Delete connection">
                        <IconButton
                            onClick={() => db.run(db.query.deleteFrom("connection").where("id", "=", connection.id))}
                            testId="delete-connection"
                        >
                            <Trash2Icon />
                        </IconButton>
                    </Tooltip>
                }
            />
            <CardContent>
                <Stack spacing={1.5}>
                    <TextField label="Name" value={connection.name} onChange={name => update({name})} fullWidth />
                    {fields.includes("baseUrl") && (
                        <TextField
                            label="Server URL"
                            placeholder="http://localhost:8080"
                            value={connection.baseUrl ?? ""}
                            onChange={baseUrl => update({baseUrl: baseUrl || null})}
                            fullWidth
                        />
                    )}
                    {fields.includes("model") && (
                        <TextField
                            label="Model"
                            helperText={
                                connection.provider === "llamacpp"
                                    ? "Leave empty to use whatever the server has loaded."
                                    : undefined
                            }
                            value={connection.model ?? ""}
                            onChange={model => update({model: model || null})}
                            fullWidth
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
                </Stack>
            </CardContent>
        </Card>
    );
};

/** Number and JSON fields keep the text being typed locally and only write it to the row once it parses. */
const parsedField = <T,>(
    stored: T | null,
    format: (value: T) => string,
    parse: (text: string) => T | null | undefined,
    save: (value: T | null) => void
) => {
    const [draft, setDraft] = useState(() => (stored === null ? "" : format(stored)));
    const parsed = parse(draft);
    return {
        value: draft,
        error: parsed === undefined,
        onChange: (text: string) => {
            setDraft(text);
            const next = parse(text);
            if (next !== undefined) {
                save(next);
            }
        }
    };
};

const parseTemperature = (text: string): number | null | undefined => {
    if (text.trim() === "") {
        return null;
    }
    const value = Number(text);
    return Number.isFinite(value) ? value : undefined;
};

const parseJsonObject = (text: string): string | null | undefined => {
    if (text.trim() === "") {
        return null;
    }
    try {
        const parsed: unknown = JSON.parse(text);
        return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? text : undefined;
    } catch {
        return undefined;
    }
};

const ModelProfileCard = ({profile}: {profile: Selectable<ModelProfile>}) => {
    const db = useDb("modelProfile");

    const update = (values: Partial<Selectable<ModelProfile>>) =>
        db.run(db.query.updateTable("modelProfile").set(values).where("id", "=", profile.id));
    const temperature = parsedField(profile.temperature, String, parseTemperature, value =>
        update({temperature: value})
    );
    const samplingParams = parsedField(
        profile.samplingParams,
        text => text,
        parseJsonObject,
        value => update({samplingParams: value})
    );

    return (
        <Card testId="model-profile">
            <CardHeader
                title={profile.name}
                subheader={profile.pattern}
                action={
                    <Tooltip title="Delete profile">
                        <IconButton
                            onClick={() => db.run(db.query.deleteFrom("modelProfile").where("id", "=", profile.id))}
                            testId="delete-model-profile"
                        >
                            <Trash2Icon />
                        </IconButton>
                    </Tooltip>
                }
            />
            <CardContent>
                <Stack spacing={1.5}>
                    <TextField label="Name" value={profile.name} onChange={name => update({name})} fullWidth />
                    <TextField
                        label="Model id pattern"
                        helperText="Case-insensitive, * matches anything. The longest matching pattern wins."
                        value={profile.pattern}
                        onChange={pattern => update({pattern})}
                        fullWidth
                    />
                    <TextField
                        label="System prompt"
                        value={profile.prompt}
                        onChange={prompt => update({prompt})}
                        multiline
                        minRows={2}
                        maxRows={8}
                        fullWidth
                    />
                    <TextField
                        label="Temperature"
                        helperText="Leave empty for the provider's default."
                        {...temperature}
                        fullWidth
                    />
                    <TextField
                        label="Sampling parameters"
                        helperText='JSON passed through to OpenAI-compatible servers, e.g. {"top_k": 64}.'
                        placeholder="{}"
                        {...samplingParams}
                        fullWidth
                    />
                </Stack>
            </CardContent>
        </Card>
    );
};

export const SettingsPage = () => {
    const db = useDb("connection", "modelProfile", "setting");
    const [, navigate] = useLocation();

    const setting = db.findUnique(db.query.selectFrom("setting").selectAll());
    const connections = db.findAll(db.query.selectFrom("connection").selectAll().orderBy("createdAt"));
    const profiles = db.findAll(db.query.selectFrom("modelProfile").selectAll().orderBy("createdAt"));

    const addConnection = (provider: ConnectionProvider) => {
        db.run(db.query.insertInto("connection").values({name: providerInfo[provider].label, provider}));
    };
    const addProfile = () => {
        db.run(db.query.insertInto("modelProfile").values({name: "New profile", pattern: "*", prompt: ""}));
    };

    return (
        <Box style={{flexGrow: 1, minHeight: 0}}>
            <Stack direction="row" spacing={1} style={{alignItems: "center", px: 2, py: 1.5}}>
                <IconButton onClick={() => navigate("/")} testId="back">
                    <ArrowLeftIcon />
                </IconButton>
                <Typography variant="h2" style={{flexGrow: 1}}>
                    Settings
                </Typography>
            </Stack>
            <Divider />
            <ScrollArea>
                <Stack spacing={2} style={{p: 2, maxWidth: 560}}>
                    <Select
                        label="Color scheme"
                        value={setting.colorScheme}
                        onChange={colorScheme =>
                            db.run(
                                db.query
                                    .updateTable("setting")
                                    .set({colorScheme: colorScheme as Selectable<Setting>["colorScheme"]})
                                    .where("id", "=", 1)
                            )
                        }
                        testId="color-scheme"
                    >
                        <MenuItem value="dark">Dark</MenuItem>
                        <MenuItem value="light">Light</MenuItem>
                    </Select>
                    <Select
                        label="Active connection"
                        value={setting.activeConnectionId ?? ""}
                        onChange={activeConnectionId =>
                            db.run(db.query.updateTable("setting").set({activeConnectionId}).where("id", "=", 1))
                        }
                        placeholder="None"
                        testId="active-connection"
                    >
                        {connections.map(connection => (
                            <MenuItem key={connection.id} value={connection.id}>
                                {connection.name}
                            </MenuItem>
                        ))}
                    </Select>
                    <Stack direction="row" spacing={1} style={{alignItems: "center"}}>
                        <Typography variant="h3" style={{flexGrow: 1}}>
                            Connections
                        </Typography>
                        <DropdownButton label="Add" variant="outlined" align="end" testId="add-connection">
                            {providers.map(provider => (
                                <MenuItem key={provider} onClick={() => addConnection(provider)}>
                                    {providerInfo[provider].label}
                                </MenuItem>
                            ))}
                        </DropdownButton>
                    </Stack>
                    {connections.map(connection => (
                        <ConnectionCard key={connection.id} connection={connection} />
                    ))}
                    <Stack direction="row" spacing={1} style={{alignItems: "center", mt: 2}}>
                        <Box style={{flexGrow: 1}}>
                            <Typography variant="h3">Model profiles</Typography>
                            <Typography variant="caption">
                                Default prompt and sampling for a model family, matched on the model id when a
                                conversation starts.
                            </Typography>
                        </Box>
                        <Button
                            variant="outlined"
                            startIcon={<PlusIcon />}
                            onClick={addProfile}
                            testId="add-model-profile"
                        >
                            Add
                        </Button>
                    </Stack>
                    {profiles.map(profile => (
                        <ModelProfileCard key={profile.id} profile={profile} />
                    ))}
                </Stack>
            </ScrollArea>
        </Box>
    );
};
