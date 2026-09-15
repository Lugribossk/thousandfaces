import {
    Alert,
    Button,
    CircularProgress,
    Link,
    List,
    ListItemButton,
    ListItemText,
    MenuItem,
    Stack,
    Typography
} from "@mui/material";
import type {Selectable} from "kysely";
import {useCallback, useEffect, useRef, useState} from "react";

import {errorMessage} from "../../data/errors.ts";
import type {Connection} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {
    compatibleProvider,
    hostedModels,
    localServer,
    probedServers,
    type ProviderGroup,
    providerInfo,
    providerLabel
} from "../../llm/connections.ts";
import type {LocalModel, LocalServer} from "../../llm/localServer.ts";
import {useActiveModelStore} from "../../llm/useActiveModel.ts";
import {Checkbox} from "../../ui/form/Checkbox.tsx";
import {FieldRow} from "../../ui/form/FieldRow.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {ArrowLeftIcon} from "../../ui/icons/Icons.tsx";

import {LlamacppGuide} from "./LlamacppGuide.tsx";
import {ModelPicker} from "./ModelPicker.tsx";

/** Hosted providers have none: their names say it all, and the rows stay short enough to fit the list on one screen. */
const descriptions: Record<string, string> = {
    llamacpp: "A llama.cpp server that is already running, here or on your network.",
    koboldcpp: "A KoboldCpp server that is already running, here or on your network.",
    [compatibleProvider]: "Any other service or server with an OpenAI-compatible chat completions API.",
    faux: "Try the app without a model. Characters answer with fixed text."
};

/** Where the API key comes from, for the providers that also sell chat subscriptions people mistake for one. */
const apiKeyNotes: Record<string, {subscription: string; console: string; url: string}> = {
    openai: {subscription: "ChatGPT", console: "platform.openai.com", url: "https://platform.openai.com/api-keys"},
    anthropic: {subscription: "Claude", console: "console.anthropic.com", url: "https://console.anthropic.com/"},
    google: {subscription: "Google AI Pro", console: "aistudio.google.com", url: "https://aistudio.google.com/apikey"},
    xai: {subscription: "SuperGrok", console: "console.x.ai", url: "https://console.x.ai/"},
    mistral: {subscription: "Le Chat", console: "console.mistral.ai", url: "https://console.mistral.ai/"}
};

const compatibleUrlHint =
    "The URL the service documents for OpenAI clients, usually ending in /v1, like https://api.example.com/v1 or " +
    "http://localhost:11434/v1 for Ollama.";

type Step = {kind: "choice"} | {kind: "guide"} | {kind: "form"; provider: string; baseUrl?: string};

/**
 * Picks a provider, fills in what it needs, tests it and saves the connection, which becomes the active one when there is
 * none. The first-run setup page and the settings' add button both show this.
 */
export const ConnectionSetup = ({onDone}: {onDone: (connectionId: string) => void}) => {
    const [step, setStep] = useState<Step>({kind: "choice"});
    const toChoice = () => setStep({kind: "choice"});
    if (step.kind === "choice") {
        return (
            <ProviderChoice
                onPick={(provider, baseUrl) => setStep({kind: "form", provider, baseUrl})}
                onGuide={() => setStep({kind: "guide"})}
            />
        );
    }
    if (step.kind === "guide") {
        return (
            <LlamacppGuide
                onBack={toChoice}
                onFound={baseUrl => setStep({kind: "form", provider: "llamacpp", baseUrl})}
            />
        );
    }
    return <ConnectionForm provider={step.provider} initialBaseUrl={step.baseUrl} onBack={toChoice} onDone={onDone} />;
};

const groupHeadings: Record<ProviderGroup, string> = {
    local: "Run a model on this machine",
    hosted: "Use a hosted model",
    other: "Other"
};

/** A local server that answered while the list was shown. */
type RunningServer = {provider: string; url: string; models: LocalModel[]};

const ProviderChoice = ({
    onPick,
    onGuide
}: {
    onPick: (provider: string, baseUrl?: string) => void;
    onGuide: () => void;
}) => {
    const running = useRunningServers();
    const groups = Object.groupBy(Object.keys(providerInfo), provider => providerInfo[provider]!.group);

    return (
        <Stack spacing={2} data-testid="provider-choice">
            {(["local", "hosted", "other"] as const).map(group => (
                <Stack key={group} spacing={0.5}>
                    <Typography variant="h6">{groupHeadings[group]}</Typography>
                    <List disablePadding sx={{pl: 2}}>
                        {group === "local" &&
                            running.map(server => (
                                <ListItemButton
                                    key={server.url}
                                    onClick={() => onPick(server.provider, server.url)}
                                    data-testid="running-server"
                                >
                                    <ListItemText
                                        primary={`${providerLabel(server.provider)} at ${server.url}`}
                                        secondary={`Running now: ${describeModels(server.models)}`}
                                    />
                                </ListItemButton>
                            ))}
                        {group === "local" && (
                            <ListItemButton onClick={onGuide} data-testid="provider-guide">
                                <ListItemText
                                    primary="Help me set up llama.cpp"
                                    secondary="Install it and start a model that fits your graphics card, step by step."
                                />
                            </ListItemButton>
                        )}
                        {(groups[group] ?? []).map(provider => (
                            <ListItemButton
                                key={provider}
                                onClick={() => onPick(provider)}
                                data-testid={`provider-${provider}`}
                            >
                                <ListItemText primary={providerLabel(provider)} secondary={descriptions[provider]} />
                            </ListItemButton>
                        ))}
                    </List>
                </Stack>
            ))}
        </Stack>
    );
};

/** Probes every local server's usual ports once and collects the ones that answer with a model. */
const useRunningServers = (): RunningServer[] => {
    const [running, setRunning] = useState<RunningServer[]>([]);
    useEffect(() => {
        const controller = new AbortController();
        for (const {provider, server} of probedServers) {
            for (const url of server.defaultUrls) {
                server.probe(url, controller.signal).then(
                    models => setRunning(previous => [...previous, {provider, url, models}]),
                    () => undefined
                );
            }
        }
        return () => controller.abort();
    }, []);
    return running;
};

type Values = {
    name: string;
    baseUrl: string;
    model: string;
    apiKey: string;
    thinking: boolean;
    vision: boolean;
    /** Set by the "add anyway" button after a failed test, never by a field. */
    skipTest: boolean;
};

const ConnectionForm = ({
    provider,
    initialBaseUrl,
    onBack,
    onDone
}: {
    provider: string;
    /** A local server already found, so its URL is filled in and what it offers is taken over once probed again. */
    initialBaseUrl?: string;
    onBack: () => void;
    onDone: (connectionId: string) => void;
}) => {
    const db = useDb("connection", "setting");
    const activeModel = useActiveModelStore();
    const fields = providerInfo[provider]?.fields ?? [];
    const models = hostedModels(provider);
    const server = localServer(provider);
    const apiKeyNote = apiKeyNotes[provider];
    /** What the chosen local server offers; with several, one has to be picked. */
    const [serverModels, setServerModels] = useState<LocalModel[]>([]);
    // Decided up front so the test runs against the very row that gets saved.
    const [id] = useState(() => crypto.randomUUID());

    const toRow = (values: Values): Selectable<Connection> => ({
        id,
        name: values.name.trim(),
        provider,
        baseUrl: fields.includes("baseUrl") ? values.baseUrl.trim() || null : null,
        model: fields.includes("model") ? values.model.trim() || null : null,
        apiKey: fields.includes("apiKey") ? values.apiKey.trim() || null : null,
        thinking: values.thinking ? 1 : 0,
        vision: values.vision ? 1 : 0,
        createdAt: new Date().toISOString()
    });

    const form = useForm<Values>({
        initialValues: {
            name: providerLabel(provider),
            baseUrl: initialBaseUrl ?? "",
            model: "",
            apiKey: "",
            thinking: true,
            vision: false,
            skipTest: false
        },
        validate: {
            name: name => name.trim() === "" && "Give the connection a name.",
            baseUrl: baseUrl => fields.includes("baseUrl") && baseUrl.trim() === "" && "Enter the server URL.",
            model: model =>
                fields.includes("model") && (!server || serverModels.length > 1) && model === "" && "Pick a model.",
            // Servers set up by the user may well be keyless; the catalog providers never are.
            apiKey: apiKey => !!models && apiKey.trim() === "" && "Enter the API key."
        },
        onSubmit: async values => {
            const {createdAt, ...row} = toRow(values);
            if (!values.skipTest) {
                await activeModel.testConnection({...row, createdAt}, new AbortController().signal);
            }
            using tx = db.transaction();
            db.run(db.query.insertInto("connection").values(row));
            const {activeConnectionId} = db.findUnique(db.query.selectFrom("setting").selectAll());
            if (activeConnectionId === null) {
                db.run(db.query.updateTable("setting").set({activeConnectionId: id}).where("id", "=", 1));
            }
            tx.commit();
            onDone(id);
        }
    });

    return (
        <Stack spacing={2} data-testid="connection-form">
            <Button
                onClick={onBack}
                startIcon={<ArrowLeftIcon />}
                sx={{alignSelf: "flex-start"}}
                disabled={form.submitting}
                data-testid="setup-back"
            >
                {providerLabel(provider)}
            </Button>
            <TextField label="Name" fullWidth testId="connection-name" {...form.field("name")} />
            {server && (
                <LocalServers
                    server={server}
                    {...form.field("baseUrl")}
                    onFound={offered => {
                        setServerModels(offered);
                        // A single model is left unnamed, so the connection follows whatever the server loads next time.
                        const picked = offered.length === 1 ? offered[0] : undefined;
                        form.setValues({
                            model: "",
                            vision: picked ? canSeeImages(picked) : form.values.vision,
                            thinking: picked?.thinking ?? form.values.thinking
                        });
                    }}
                />
            )}
            {fields.includes("baseUrl") && !server && (
                <TextField
                    label="Server URL"
                    placeholder="https://example.com/v1"
                    helperText={compatibleUrlHint}
                    fullWidth
                    testId="connection-base-url"
                    {...form.field("baseUrl")}
                />
            )}
            {fields.includes("model") && !models && !server && (
                <TextField
                    label="Model"
                    placeholder="The model name the service expects"
                    fullWidth
                    testId="connection-model"
                    {...form.field("model")}
                />
            )}
            {fields.includes("model") && !models && server && serverModels.length > 1 && (
                <Select
                    label="Model"
                    placeholder="Pick a model"
                    testId="connection-model"
                    {...form.field("model")}
                    onChange={name => {
                        const picked = serverModels.find(model => localModelName(model) === name);
                        form.setValues({model: name, vision: picked ? canSeeImages(picked) : form.values.vision});
                    }}
                >
                    {serverModels.map(model => (
                        <MenuItem key={model.id} value={localModelName(model)}>
                            {model.alias ? `${model.alias} (${model.id})` : model.id}
                        </MenuItem>
                    ))}
                </Select>
            )}
            {fields.includes("model") && models && (
                <ModelPicker models={models} testId="connection-model" {...form.field("model")} />
            )}
            {fields.includes("apiKey") && apiKeyNote && (
                <Alert severity="info" data-testid="api-key-note">
                    {`A ${apiKeyNote.subscription} subscription does not include API access and cannot be used here. The key comes from a developer account at `}
                    <Link href={apiKeyNote.url}>{apiKeyNote.console}</Link>, where usage is billed separately.
                </Alert>
            )}
            {fields.includes("apiKey") && (
                <TextField
                    label={models ? "API key" : "API key, if the server wants one"}
                    type="password"
                    fullWidth
                    testId="connection-api-key"
                    {...form.field("apiKey")}
                />
            )}
            {fields.includes("thinking") && (
                <Checkbox
                    label="Let the model think before replying"
                    testId="connection-thinking"
                    {...form.field("thinking")}
                />
            )}
            {fields.includes("vision") && (
                <Checkbox label="The model can see images" testId="connection-vision" {...form.field("vision")} />
            )}
            {form.submitError && (
                <Alert
                    severity="error"
                    action={
                        <Button color="error" size="small" onClick={() => void form.submit({skipTest: true})}>
                            Add anyway
                        </Button>
                    }
                    data-testid="connection-test-error"
                >
                    {form.submitError.message}
                </Alert>
            )}
            <Button
                variant="contained"
                sx={{alignSelf: "flex-end"}}
                data-testid="add-connection"
                {...form.submitButton}
            >
                {provider === "faux" ? "Add" : "Test and add"}
            </Button>
        </Stack>
    );
};

/**
 * The alias when there is one, since the server takes either and the alias is what the model profile patterns are written
 * for; a router's full id like unsloth/gemma-4-12b-it-GGUF:Q5_K_XL matches none of them.
 */
const localModelName = (model: LocalModel): string => model.alias ?? model.id;

/** What the server says, or a rough guess from the model id for servers that do not say. */
const canSeeImages = (model: LocalModel): boolean =>
    model.vision ?? /vl|vision|gemma-?[34]|llava|pixtral/i.test(model.id);

type Probe = {url: string; state: "probing" | LocalModel[] | {error: string}};

/**
 * Looks for the server on the usual ports and shows what each has loaded, so picking one fills in the URL. A URL typed
 * into the field is checked on request too.
 */
const LocalServers = ({
    server,
    value,
    onChange,
    onFound,
    disabled,
    error,
    helperText
}: {
    server: LocalServer;
    value: string;
    onChange: (value: string) => void;
    /** Called with what the server at the picked URL offers. */
    onFound: (offered: LocalModel[]) => void;
    disabled: boolean;
    error?: boolean;
    helperText?: string;
}) => {
    // The URL picked before the form opened is probed like the defaults, so its models are taken over when they arrive.
    const [probes, setProbes] = useState<Probe[]>(() =>
        [...new Set([...server.defaultUrls, ...(value ? [value] : [])])].map(url => ({url, state: "probing"}))
    );
    const initialUrls = useRef(probes.map(entry => entry.url));
    const selected = useRef({value, onFound});
    useEffect(() => {
        selected.current = {value, onFound};
    });

    /** Asks the server and records the answer against its row, which is already shown as probing. */
    const ask = useCallback(
        (url: string) =>
            void server.probe(url).then(
                offered => {
                    setProbes(previous => previous.map(entry => (entry.url === url ? {url, state: offered} : entry)));
                    if (selected.current.value === url) {
                        selected.current.onFound(offered);
                    }
                },
                (cause: unknown) =>
                    setProbes(previous =>
                        previous.map(entry => (entry.url === url ? {url, state: {error: errorMessage(cause)}} : entry))
                    )
            ),
        [server]
    );
    const probe = (url: string) => {
        setProbes(previous => [...previous.filter(entry => entry.url !== url), {url, state: "probing"}]);
        ask(url);
    };
    // Once, for the rows that start out as probing; the field's button probes the rest.
    useEffect(() => {
        for (const url of initialUrls.current) {
            ask(url);
        }
    }, [ask]);

    const pick = (entry: Probe) => {
        onChange(entry.url);
        if (Array.isArray(entry.state)) {
            onFound(entry.state);
        }
    };

    return (
        <Stack spacing={1}>
            <List disablePadding dense data-testid="local-servers">
                {probes.map(entry => (
                    <ListItemButton
                        key={entry.url}
                        selected={entry.url === value}
                        onClick={() => pick(entry)}
                        disabled={disabled}
                    >
                        <ListItemText primary={entry.url} secondary={describeProbe(entry)} />
                        {entry.state === "probing" && <CircularProgress size={16} />}
                    </ListItemButton>
                ))}
            </List>
            <FieldRow>
                <TextField
                    label="Server URL"
                    placeholder={server.defaultUrls[0]}
                    value={value}
                    onChange={onChange}
                    onSubmit={() => probe(value)}
                    disabled={disabled}
                    error={error}
                    helperText={helperText}
                    fullWidth
                    testId="connection-base-url"
                />
                <Button
                    variant="outlined"
                    onClick={() => probe(value)}
                    disabled={disabled || value.trim() === ""}
                    sx={{flexShrink: 0}}
                    data-testid="probe-server"
                >
                    Check
                </Button>
            </FieldRow>
            <Typography variant="caption" color="text.secondary">
                {server.hint}
            </Typography>
        </Stack>
    );
};

const describeProbe = ({state}: Probe): string => {
    if (state === "probing") {
        return "Looking…";
    }
    if (!Array.isArray(state)) {
        return "Not reachable";
    }
    return describeModels(state);
};

const describeModels = (models: LocalModel[]): string => {
    const [model] = models;
    if (model && models.length === 1) {
        // Context sizes are powers of two, so 32768 reads as the 32k everyone calls it rather than 33k.
        const context = model.contextWindow ? `${Math.round(model.contextWindow / 1024)}k tokens of context` : "";
        return [localModelName(model), context].filter(part => part).join(", ");
    }
    return `${models.length} models: ${models.map(localModelName).join(", ")}`;
};
