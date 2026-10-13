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
import type {TFunction} from "i18next";
import type {Selectable} from "kysely";
import React, {useCallback, useEffect, useRef, useState} from "react";
import {Trans, useTranslation} from "react-i18next";

import {errorMessage} from "../../data/errors.ts";
import type {Connection} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {storeApiKey} from "../../llm/apiKeys.ts";
import {
    compatibleProvider,
    compatibleTtsProvider,
    type ConnectionType,
    fauxTtsProvider,
    hostedModels,
    localServer,
    probedServers,
    type ProviderGroup,
    providerInfo,
    providerType
} from "../../llm/connections.ts";
import type {LocalModel, LocalServer} from "../../llm/localServer.ts";
import {useActiveTtsStore} from "../../llm/tts/useActiveTts.ts";
import {useTts} from "../../llm/tts/useTts.ts";
import {useActiveModelStore} from "../../llm/useActiveModel.ts";
import {Checkbox} from "../../ui/form/Checkbox.tsx";
import {FieldRow} from "../../ui/form/FieldRow.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {useForm} from "../../ui/form/useForm.ts";
import {ArrowLeftIcon} from "../../ui/icons/Icons.tsx";

import {LlamacppGuide} from "./LlamacppGuide.tsx";
import {LlamacppInstall} from "./LlamacppInstall.tsx";
import {ModelPicker} from "./ModelPicker.tsx";
import {providerName} from "./providerName.ts";

/**
 * The providers with a description under their name, by the key of it. Hosted providers have none: their names say it
 * all, and the rows stay short enough to fit the list on one screen.
 */
const descriptionKeys: Record<
    string,
    "llamacpp" | "koboldcpp" | "compatible" | "faux" | "audiocpp" | "compatibleTts" | "fauxTts" | undefined
> = {
    llamacpp: "llamacpp",
    koboldcpp: "koboldcpp",
    [compatibleProvider]: "compatible",
    faux: "faux",
    audiocpp: "audiocpp",
    [compatibleTtsProvider]: "compatibleTts",
    [fauxTtsProvider]: "fauxTts"
};

/** The providers with nothing to reach, so adding one needs no test. */
const untested = new Set(["faux", fauxTtsProvider]);

/** Where the API key comes from, for the providers that also sell chat subscriptions people mistake for one. */
const apiKeyNotes: Record<string, {subscription: string; console: string; url: string}> = {
    openai: {subscription: "ChatGPT", console: "platform.openai.com", url: "https://platform.openai.com/api-keys"},
    anthropic: {subscription: "Claude", console: "console.anthropic.com", url: "https://console.anthropic.com/"},
    google: {subscription: "Google AI Pro", console: "aistudio.google.com", url: "https://aistudio.google.com/apikey"},
    xai: {subscription: "SuperGrok", console: "console.x.ai", url: "https://console.x.ai/"},
    mistral: {subscription: "Le Chat", console: "console.mistral.ai", url: "https://console.mistral.ai/"}
};

type Step = {kind: "choice"} | {kind: "install"} | {kind: "guide"} | {kind: "form"; provider: string; baseUrl?: string};

/**
 * Picks a provider of the given type, fills in what it needs, tests it and saves the connection, which becomes the
 * active one of its type when there is none. The first-run setup page and the settings' add button both show this.
 */
export const ConnectionSetup: React.FunctionComponent<{
    type: ConnectionType;
    onDone: (connectionId: string) => void;
}> = ({type, onDone}) => {
    const [step, setStep] = useState<Step>({kind: "choice"});
    const toChoice = () => setStep({kind: "choice"});
    if (step.kind === "choice") {
        return (
            <ProviderChoice
                type={type}
                onPick={(provider, baseUrl) => setStep({kind: "form", provider, baseUrl})}
                onInstall={() => setStep({kind: "install"})}
                onGuide={() => setStep({kind: "guide"})}
            />
        );
    }
    if (step.kind === "install") {
        return <LlamacppInstall onBack={toChoice} onDone={onDone} />;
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

/** The headings of each type of connection, in the order to show them. */
const providerGroups: Record<ConnectionType, ProviderGroup[]> = {
    text: ["local", "hosted", "other"],
    tts: ["tts"]
};

/** A local server that answered while the list was shown, listed under the group of its provider. */
type RunningServer = {provider: string; group: ProviderGroup; url: string; models: LocalModel[]};

const ProviderChoice: React.FunctionComponent<{
    type: ConnectionType;
    onPick: (provider: string, baseUrl?: string) => void;
    onInstall: () => void;
    onGuide: () => void;
}> = ({type, onPick, onInstall, onGuide}) => {
    const running = useRunningServers(type);
    const {t} = useTranslation();
    const groups = Object.groupBy(Object.keys(providerInfo), provider => providerInfo[provider]!.group);
    const describe = (provider: string): string | undefined => {
        const key = descriptionKeys[provider];
        return key && t(`setup.providers.${key}`);
    };

    return (
        <Stack spacing={2} data-testid="provider-choice">
            {providerGroups[type].map(group => (
                <Stack key={group} spacing={0.5}>
                    <Typography variant="h6">{t(`setup.groups.${group}`)}</Typography>
                    <List disablePadding sx={{pl: 2}}>
                        {running
                            .filter(server => server.group === group)
                            .map(server => (
                                <ListItemButton
                                    key={server.url}
                                    onClick={() => onPick(server.provider, server.url)}
                                    data-testid="running-server"
                                >
                                    <ListItemText
                                        primary={t("setup.runningAt", {
                                            label: providerName(server.provider, t),
                                            url: server.url
                                        })}
                                        secondary={t("setup.runningNow", {models: describeModels(server.models, t)})}
                                    />
                                </ListItemButton>
                            ))}
                        {group === "local" && (
                            <ListItemButton onClick={onInstall} data-testid="provider-install">
                                <ListItemText
                                    primary={t("setup.install.title")}
                                    secondary={t("setup.install.subtitle")}
                                />
                            </ListItemButton>
                        )}
                        {group === "local" && (
                            <ListItemButton onClick={onGuide} data-testid="provider-guide">
                                <ListItemText primary={t("setup.guide.title")} secondary={t("setup.guide.subtitle")} />
                            </ListItemButton>
                        )}
                        {(groups[group] ?? []).map(provider => (
                            <ListItemButton
                                key={provider}
                                onClick={() => onPick(provider)}
                                data-testid={`provider-${provider}`}
                            >
                                <ListItemText primary={providerName(provider, t)} secondary={describe(provider)} />
                            </ListItemButton>
                        ))}
                    </List>
                </Stack>
            ))}
        </Stack>
    );
};

/** Probes the usual ports of the local servers of the type once and collects the ones that answer with a model. */
const useRunningServers = (type: ConnectionType): RunningServer[] => {
    const [running, setRunning] = useState<RunningServer[]>([]);
    useEffect(() => {
        const controller = new AbortController();
        for (const {provider, server, group} of probedServers.filter(entry => providerType(entry.group) === type)) {
            for (const url of server.defaultUrls) {
                server.probe(url, controller.signal).then(
                    models => setRunning(previous => [...previous, {provider, group, url, models}]),
                    () => undefined
                );
            }
        }
        return () => controller.abort();
    }, [type]);
    return running;
};

type Values = {
    name: string;
    baseUrl: string;
    model: string;
    apiKey: string;
    voice: string;
    thinking: boolean;
    vision: boolean;
    /** Set by the "add anyway" button after a failed test, never by a field. */
    skipTest: boolean;
};

const ConnectionForm: React.FunctionComponent<{
    provider: string;
    /** A local server already found, so its URL is filled in and what it offers is taken over once probed again. */
    initialBaseUrl?: string;
    onBack: () => void;
    onDone: (connectionId: string) => void;
}> = ({provider, initialBaseUrl, onBack, onDone}) => {
    const db = useDb("connection", "setting");
    const activeModel = useActiveModelStore();
    const activeTts = useActiveTtsStore();
    const tts = useTts();
    const {t} = useTranslation();
    const info = providerInfo[provider];
    const fields = info?.fields ?? [];
    const type = providerType(info?.group ?? "other");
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
        type,
        provider,
        baseUrl: fields.includes("baseUrl") ? values.baseUrl.trim() || null : null,
        model: fields.includes("model") ? values.model.trim() || null : null,
        apiKey: fields.includes("apiKey") ? values.apiKey.trim() || null : null,
        voice: fields.includes("voice") ? values.voice.trim() || null : null,
        thinking: values.thinking ? 1 : 0,
        vision: values.vision ? 1 : 0,
        managed: null,
        modelTier: null,
        serverPath: null,
        createdAt: new Date().toISOString()
    });

    /** Resolves the connection and makes a request; a speech connection's test phrase is played so the voice is heard. */
    const test = async (row: Selectable<Connection>) => {
        if (type === "tts") {
            const wav = await activeTts.testConnection(row, new AbortController().signal);
            // Heard while the connection is saved; a phrase that will not play is a failed test like any other.
            await tts.play(wav).scheduled;
        } else {
            await activeModel.testConnection(row, new AbortController().signal);
        }
    };

    const form = useForm<Values>({
        initialValues: {
            name: providerName(provider, t),
            baseUrl: initialBaseUrl ?? "",
            model: "",
            apiKey: "",
            voice: "",
            thinking: true,
            vision: false,
            skipTest: false
        },
        validate: {
            name: name => name.trim() === "" && t("setup.nameRequired"),
            baseUrl: baseUrl => fields.includes("baseUrl") && baseUrl.trim() === "" && t("setup.urlRequired"),
            model: model =>
                fields.includes("model") &&
                (!server || serverModels.length > 1) &&
                model === "" &&
                t("setup.modelRequired"),
            // Servers set up by the user may well be keyless; the catalog providers never are.
            apiKey: apiKey => !!models && apiKey.trim() === "" && t("setup.apiKeyRequired")
        },
        onSubmit: async values => {
            const {createdAt, ...row} = toRow(values);
            if (!values.skipTest && !untested.has(provider)) {
                await test({...row, createdAt});
            }
            // Encrypted only once the test has passed, since the test runs against the key as it was typed.
            const apiKey = row.apiKey === null ? null : await storeApiKey(row.apiKey);
            using tx = db.transaction();
            db.run(db.query.insertInto("connection").values({...row, apiKey}));
            // The first connection of its type becomes the active one, so nothing more has to be set up.
            const setting = db.findUnique(db.query.selectFrom("setting").selectAll());
            if (type === "text" && setting.activeConnectionId === null) {
                db.run(db.query.updateTable("setting").set({activeConnectionId: id}).where("id", "=", 1));
            }
            if (type === "tts" && setting.activeTtsConnectionId === null) {
                db.run(db.query.updateTable("setting").set({activeTtsConnectionId: id}).where("id", "=", 1));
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
                {providerName(provider, t)}
            </Button>
            <TextField label={t("common.name")} fullWidth testId="connection-name" {...form.field("name")} />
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
                    label={t("settings.connections.serverUrl")}
                    placeholder={type === "tts" ? "https://api.openai.com/v1" : "https://example.com/v1"}
                    helperText={type === "tts" ? t("setup.compatibleTtsUrlHint") : t("setup.compatibleUrlHint")}
                    fullWidth
                    testId="connection-base-url"
                    {...form.field("baseUrl")}
                />
            )}
            {fields.includes("model") && !models && !server && (
                <TextField
                    label={t("settings.connections.model")}
                    placeholder={type === "tts" ? "gpt-4o-mini-tts" : t("setup.modelPlaceholder")}
                    fullWidth
                    testId="connection-model"
                    {...form.field("model")}
                />
            )}
            {fields.includes("model") && !models && server && serverModels.length > 1 && (
                <Select
                    label={t("settings.connections.model")}
                    placeholder={t("setup.pickModel")}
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
                    <Trans
                        i18nKey="setup.apiKeyNote"
                        values={{subscription: apiKeyNote.subscription, console: apiKeyNote.console}}
                    >
                        <Link href={apiKeyNote.url} />
                    </Trans>
                </Alert>
            )}
            {fields.includes("apiKey") && (
                <TextField
                    label={models ? t("settings.connections.apiKey") : t("setup.apiKeyOptional")}
                    type="password"
                    fullWidth
                    testId="connection-api-key"
                    {...form.field("apiKey")}
                />
            )}
            {fields.includes("voice") && (
                <TextField
                    label={t("settings.connections.voice")}
                    placeholder="alloy"
                    helperText={t("setup.voiceHint")}
                    fullWidth
                    testId="connection-voice"
                    {...form.field("voice")}
                />
            )}
            {fields.includes("thinking") && (
                <Checkbox
                    label={t("settings.connections.thinking")}
                    testId="connection-thinking"
                    {...form.field("thinking")}
                />
            )}
            {fields.includes("vision") && (
                <Checkbox
                    label={t("settings.connections.vision")}
                    testId="connection-vision"
                    {...form.field("vision")}
                />
            )}
            {form.submitError && (
                <Alert
                    severity="error"
                    action={
                        <Button color="error" size="small" onClick={() => void form.submit({skipTest: true})}>
                            {t("setup.addAnyway")}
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
                {untested.has(provider) ? t("common.add") : t("setup.testAndAdd")}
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
const LocalServers: React.FunctionComponent<{
    server: LocalServer;
    value: string;
    onChange: (value: string) => void;
    /** Called with what the server at the picked URL offers. */
    onFound: (offered: LocalModel[]) => void;
    disabled: boolean;
    error?: boolean;
    helperText?: string;
}> = ({server, value, onChange, onFound, disabled, error, helperText}) => {
    const {t} = useTranslation();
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
                        <ListItemText primary={entry.url} secondary={describeProbe(entry, t)} />
                        {entry.state === "probing" && <CircularProgress size={16} />}
                    </ListItemButton>
                ))}
            </List>
            <FieldRow>
                <TextField
                    label={t("settings.connections.serverUrl")}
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
                    {t("setup.check")}
                </Button>
            </FieldRow>
            <Typography variant="caption">{server.hint}</Typography>
        </Stack>
    );
};

const describeProbe = ({state}: Probe, t: TFunction): string => {
    if (state === "probing") {
        return t("setup.probing");
    }
    if (!Array.isArray(state)) {
        return t("setup.notReachable");
    }
    return describeModels(state, t);
};

const describeModels = (models: LocalModel[], t: TFunction): string => {
    const [model] = models;
    if (model && models.length === 1) {
        // Context sizes are powers of two, so 32768 reads as the 32k everyone calls it rather than 33k.
        const context = model.contextWindow
            ? t("setup.contextSize", {kiloTokens: Math.round(model.contextWindow / 1024)})
            : "";
        return [localModelName(model), context].filter(part => part).join(", ");
    }
    return t("setup.modelList", {count: models.length, names: models.map(localModelName).join(", ")});
};
