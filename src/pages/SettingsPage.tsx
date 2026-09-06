import {Alert, Box, Button, Card, CardContent, IconButton, MenuItem, Stack, Tooltip, Typography} from "@mui/material";
import type {Selectable} from "kysely";
import {useState} from "react";

import {errorMessage} from "../data/errors.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import type {Connection, ModelProfile} from "../db/schema.ts";
import {type ConnectionProvider, providerInfo} from "../llm/connections.ts";
import {CardHeader} from "../ui/CardHeader.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {DropdownButton} from "../ui/button/DropdownButton.tsx";
import {Checkbox} from "../ui/form/Checkbox.tsx";
import {Select} from "../ui/form/Select.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {PlusIcon, Trash2Icon, UploadIcon} from "../ui/icons/Icons.tsx";
import {parseThemeFile} from "../ui/theme/themeDefinition.ts";

import {PageHeader} from "./PageHeader.tsx";

const providers = Object.keys(providerInfo) as ConnectionProvider[];

const ConnectionCard = ({connection}: {connection: Selectable<Connection>}) => {
    const db = useDb("connection");
    const {label, fields} = providerInfo[connection.provider];

    const update = (values: Partial<Selectable<Connection>>) =>
        db.run(db.query.updateTable("connection").set(values).where("id", "=", connection.id));

    return (
        <Card data-testid="connection">
            <CardHeader
                title={connection.name}
                subheader={label}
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
        <Card data-testid="model-profile">
            <CardHeader
                title={profile.name}
                subheader={profile.pattern}
                action={
                    <Tooltip title="Delete profile">
                        <IconButton
                            onClick={() => db.run(db.query.deleteFrom("modelProfile").where("id", "=", profile.id))}
                            data-testid="delete-model-profile"
                        >
                            <Trash2Icon />
                        </IconButton>
                    </Tooltip>
                }
            />
            <CardContent>
                <Stack spacing={2}>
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
    const db = useDb("connection", "modelProfile", "setting", "theme");
    const [importing, setImporting] = useState(false);
    const [importError, setImportError] = useState<string | undefined>(undefined);

    const setting = db.findUnique(db.query.selectFrom("setting").selectAll());
    const connections = db.findAll(db.query.selectFrom("connection").selectAll().orderBy("createdAt"));
    const profiles = db.findAll(db.query.selectFrom("modelProfile").selectAll().orderBy("createdAt"));
    const themes = db.findAll(db.query.selectFrom("theme").select(["id", "name"]).orderBy("createdAt"));
    const activeThemeId = setting.themeId ?? themes[0]?.id;

    /** Deleting the theme in use moves the setting to the oldest remaining one, so it never points nowhere. */
    const deleteTheme = (id: string) => {
        using tx = db.transaction();
        db.run(db.query.deleteFrom("theme").where("id", "=", id));
        const next = themes.find(theme => theme.id !== id);
        db.run(
            db.query
                .updateTable("setting")
                .set({themeId: next?.id ?? null})
                .where("id", "=", 1)
        );
        tx.commit();
    };

    /** Reads a theme file, checks it and adds it as the theme in use. */
    const importTheme = async () => {
        setImporting(true);
        setImportError(undefined);
        try {
            const file = await window.files.openFile({
                title: "Import a theme",
                filters: [{name: "Theme files", extensions: ["json"]}]
            });
            if (file) {
                const {name, ...definition} = parseThemeFile(JSON.parse(new TextDecoder().decode(file.data)));
                const {id} = db.run(
                    db.query
                        .insertInto("theme")
                        .values({name, definition: JSON.stringify(definition)})
                        .returning("id")
                );
                db.run(db.query.updateTable("setting").set({themeId: id}).where("id", "=", 1));
            }
        } catch (error) {
            setImportError(errorMessage(error));
        } finally {
            setImporting(false);
        }
    };

    const addConnection = (provider: ConnectionProvider) => {
        db.run(db.query.insertInto("connection").values({name: providerInfo[provider].label, provider}));
    };
    const addProfile = () => {
        db.run(db.query.insertInto("modelProfile").values({name: "New profile", pattern: "*", prompt: ""}));
    };

    return (
        <Stack sx={{flexGrow: 1, minHeight: 0}}>
            <PageHeader title="Settings" backTo="/" />
            <ScrollArea spacing={2} padding={2}>
                <Stack direction="row" spacing={1} sx={{alignItems: "flex-start"}}>
                    <Select
                        label="Theme"
                        value={activeThemeId ?? ""}
                        onChange={themeId => db.run(db.query.updateTable("setting").set({themeId}).where("id", "=", 1))}
                        sx={{minWidth: 240}}
                        testId="theme"
                    >
                        {themes.map(theme => (
                            <MenuItem key={theme.id} value={theme.id}>
                                {theme.name}
                            </MenuItem>
                        ))}
                    </Select>
                    <Tooltip title="Import a theme from a JSON file, see docs/themes for an example">
                        <IconButton onClick={() => void importTheme()} loading={importing} data-testid="import-theme">
                            <UploadIcon />
                        </IconButton>
                    </Tooltip>
                    <Tooltip title={themes.length > 1 ? "Delete the theme" : "The last theme cannot be deleted"}>
                        <span>
                            <IconButton
                                onClick={() => activeThemeId && deleteTheme(activeThemeId)}
                                disabled={themes.length <= 1}
                                data-testid="delete-theme"
                            >
                                <Trash2Icon />
                            </IconButton>
                        </span>
                    </Tooltip>
                </Stack>
                {importError && (
                    <Alert severity="error" onClose={() => setImportError(undefined)} data-testid="import-theme-error">
                        {importError}
                    </Alert>
                )}
                <Select
                    label="Active connection"
                    value={setting.activeConnectionId ?? ""}
                    onChange={activeConnectionId =>
                        db.run(db.query.updateTable("setting").set({activeConnectionId}).where("id", "=", 1))
                    }
                    placeholder="None"
                    sx={{alignSelf: "flex-start", minWidth: 240}}
                    testId="active-connection"
                >
                    {connections.map(connection => (
                        <MenuItem key={connection.id} value={connection.id}>
                            {connection.name}
                        </MenuItem>
                    ))}
                </Select>
                <Stack direction="row" spacing={1} sx={{alignItems: "center"}}>
                    <Typography variant="h3" sx={{flexGrow: 1}}>
                        Connections
                    </Typography>
                    <DropdownButton label="Add" variant="outlined" align="end" data-testid="add-connection">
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
                <Stack direction="row" spacing={1} sx={{alignItems: "center", mt: 2}}>
                    <Box sx={{flexGrow: 1}}>
                        <Typography variant="h3">Model profiles</Typography>
                        <Typography variant="caption" color="text.secondary">
                            Default prompt and sampling for a model family, matched on the model id when a conversation
                            starts.
                        </Typography>
                    </Box>
                    <Button
                        variant="outlined"
                        startIcon={<PlusIcon />}
                        onClick={addProfile}
                        data-testid="add-model-profile"
                    >
                        Add
                    </Button>
                </Stack>
                {profiles.map(profile => (
                    <ModelProfileCard key={profile.id} profile={profile} />
                ))}
            </ScrollArea>
        </Stack>
    );
};
