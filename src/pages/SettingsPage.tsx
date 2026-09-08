import {
    Alert,
    Box,
    Button,
    Card,
    CardContent,
    DialogContent,
    IconButton,
    MenuItem,
    Radio,
    Stack,
    Tooltip,
    Typography
} from "@mui/material";
import type {Selectable} from "kysely";
import {useEffect, useState} from "react";

import {errorMessage} from "../data/errors.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import type {Connection, ModelProfile} from "../db/schema.ts";
import {hostedModels, providerInfo, providerLabel} from "../llm/connections.ts";
import {type LlamacppModel, probeLlamacpp} from "../llm/llamacpp.ts";
import {parseSamplingParams} from "../prompt/samplingParams.ts";
import {CardHeader} from "../ui/CardHeader.tsx";
import {DialogWithClose} from "../ui/DialogWithClose.tsx";
import {PageHeader} from "../ui/PageHeader.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {Checkbox} from "../ui/form/Checkbox.tsx";
import {FieldRow} from "../ui/form/FieldRow.tsx";
import {Select} from "../ui/form/Select.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {PaletteIcon, PlusIcon, Trash2Icon, UserIcon} from "../ui/icons/Icons.tsx";

import {ConnectionSetup} from "./ConnectionSetup.tsx";

/** Asks the connection's llama.cpp server what it offers, a moment after the URL last changed since typing saves as it goes. */
const useLlamacppModels = (connection: Selectable<Connection>): LlamacppModel[] => {
    const [offered, setOffered] = useState<LlamacppModel[]>([]);
    const {provider, baseUrl} = connection;
    useEffect(() => {
        if (provider !== "llamacpp" || !baseUrl) {
            setOffered([]);
            return;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => {
            probeLlamacpp(baseUrl, controller.signal).then(setOffered, () => {
                if (!controller.signal.aborted) {
                    setOffered([]);
                }
            });
        }, probeDelayMs);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [provider, baseUrl]);
    return offered;
};

const probeDelayMs = 500;

const ConnectionCard = ({connection, active}: {connection: Selectable<Connection>; active: boolean}) => {
    const db = useDb("connection", "setting");
    const fields = providerInfo[connection.provider]?.fields ?? [];
    const models = hostedModels(connection.provider);
    const serverModels = useLlamacppModels(connection);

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
                            placeholder="http://localhost:9931"
                            value={connection.baseUrl ?? ""}
                            onChange={baseUrl => update({baseUrl: baseUrl || null})}
                            fullWidth
                        />
                    )}
                    {fields.includes("model") && !models && (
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
                        <Select
                            label="Model"
                            value={connection.model ?? ""}
                            onChange={model => update({model: model || null})}
                            placeholder="Pick a model"
                            testId="connection-model"
                        >
                            {models.map(model => (
                                <MenuItem key={model.id} value={model.id}>
                                    {model.name}
                                </MenuItem>
                            ))}
                        </Select>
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

/** The text as typed when it is valid sampling parameters, so the row keeps the user's formatting. */
const validSamplingParams = (text: string): string | null | undefined => {
    if (text.trim() === "") {
        return null;
    }
    try {
        parseSamplingParams(text);
        return text;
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
        validSamplingParams,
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
                        label="Roleplay prompt"
                        helperText="The roleplay framing that starts the system prompt of each new conversation."
                        value={profile.roleplayPrompt}
                        onChange={roleplayPrompt => update({roleplayPrompt})}
                        multiline
                        minRows={2}
                        maxRows={8}
                        fullWidth
                    />
                    <TextField
                        label="Immersion prompt"
                        helperText="Keeps the model in the fiction, sent last to each conversation and to the character and scenario creators."
                        value={profile.immersionPrompt}
                        onChange={immersionPrompt => update({immersionPrompt})}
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
    const [addingConnection, setAddingConnection] = useState(false);

    const setting = db.findUnique(db.query.selectFrom("setting").selectAll());
    const connections = db.findAll(db.query.selectFrom("connection").selectAll().orderBy("createdAt"));
    const profiles = db.findAll(db.query.selectFrom("modelProfile").selectAll().orderBy("createdAt"));
    const themes = db.findAll(db.query.selectFrom("theme").select(["id", "name"]).orderBy("createdAt"));
    const activeThemeId = setting.themeId ?? themes[0]?.id;

    const addProfile = () => {
        db.run(db.query.insertInto("modelProfile").values({name: "New profile", pattern: "*", roleplayPrompt: ""}));
    };

    return (
        <Stack sx={{flexGrow: 1, minHeight: 0}}>
            <PageHeader title="Settings" backTo="/" />
            <ScrollArea spacing={2} padding={2}>
                <FieldRow>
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
                    <Button variant="outlined" startIcon={<PaletteIcon />} href="/themes" data-testid="themes">
                        Themes
                    </Button>
                </FieldRow>
                <Button
                    variant="outlined"
                    startIcon={<UserIcon />}
                    href="/personas"
                    sx={{alignSelf: "flex-start"}}
                    data-testid="personas"
                >
                    Personas
                </Button>
                <Stack direction="row" spacing={1} sx={{alignItems: "center", mt: 2}}>
                    <Box sx={{flexGrow: 1}}>
                        <Typography variant="h3">Connections</Typography>
                        <Typography variant="caption" color="text.secondary">
                            The selected one is used for conversations.
                        </Typography>
                    </Box>
                    <Button variant="outlined" onClick={() => setAddingConnection(true)} data-testid="add-connection">
                        Add
                    </Button>
                </Stack>
                {addingConnection && (
                    <DialogWithClose
                        title="Add connection"
                        onClose={() => setAddingConnection(false)}
                        disableBackdropClose
                        fullWidth
                        maxWidth="sm"
                        testId="add-connection-dialog"
                    >
                        <DialogContent>
                            <ConnectionSetup onDone={() => setAddingConnection(false)} />
                        </DialogContent>
                    </DialogWithClose>
                )}
                {connections.map(connection => (
                    <ConnectionCard
                        key={connection.id}
                        connection={connection}
                        active={connection.id === setting.activeConnectionId}
                    />
                ))}
                <Stack direction="row" spacing={1} sx={{alignItems: "center", mt: 2}}>
                    <Box sx={{flexGrow: 1}}>
                        <Typography variant="h3">Model profiles</Typography>
                        <Typography variant="caption" color="text.secondary">
                            Default prompts and sampling for a model family, matched on the model id when a conversation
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
