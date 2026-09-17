import {Alert, Button, IconButton, Link, MenuItem, Stack, Tooltip, Typography} from "@mui/material";
import React, {Fragment, type ReactNode, useEffect, useState} from "react";
import {Trans, useTranslation} from "react-i18next";

import {llamacppServer} from "../../llm/llamacpp.ts";
import {currentPlatform, installCommand, type ModelTier, modelTiers, serveCommand} from "../../llm/llamacppSetup.ts";
import type {LocalModel} from "../../llm/localServer.ts";
import {Select} from "../../ui/form/Select.tsx";
import {ArrowLeftIcon, CheckIcon, CopyIcon} from "../../ui/icons/Icons.tsx";

/** How often to look for the server while the guide is open. It takes minutes to install and download a model. */
const pollIntervalMs = 4000;

/**
 * Walks someone without llama.cpp through installing it and serving a model that fits their GPU, then hands the
 * server over as soon as it answers.
 */
export const LlamacppGuide: React.FunctionComponent<{
    onBack: () => void;
    /** Called when the user picks the server that appeared, with where it is. */
    onFound: (baseUrl: string) => void;
}> = ({onBack, onFound}) => {
    const [tierId, setTierId] = useState<string>("");
    const tier: ModelTier | undefined = modelTiers.find(candidate => candidate.id === tierId);
    const found = useServerWatch();
    const {t} = useTranslation();

    return (
        <Stack spacing={2} data-testid="llamacpp-guide">
            <Button
                onClick={onBack}
                startIcon={<ArrowLeftIcon />}
                sx={{alignSelf: "flex-start"}}
                data-testid="setup-back"
            >
                {t("setup.llamacpp.title")}
            </Button>
            <Typography color="text.secondary">{t("setup.llamacpp.intro")}</Typography>

            <Step number={1} title={t("setup.llamacpp.install")}>
                <Typography color="text.secondary">
                    {currentPlatform() === "windows"
                        ? t("setup.llamacpp.openPowershell")
                        : t("setup.llamacpp.openTerminal")}{" "}
                    <Trans i18nKey="setup.llamacpp.installBody">
                        <Link href="https://llama.app" />
                    </Trans>
                </Typography>
                <Command text={installCommand(currentPlatform())} testId="install-command" />
            </Step>

            <Step number={2} title={t("setup.llamacpp.serve")}>
                <Typography color="text.secondary">{t("setup.llamacpp.serveBody")}</Typography>
                <Select
                    label={t("setup.llamacpp.graphicsMemory")}
                    placeholder={t("setup.llamacpp.pickSize")}
                    value={tierId}
                    onChange={setTierId}
                    testId="model-tier"
                    sx={{alignSelf: "flex-start", minWidth: 220, mt: 2}}
                >
                    {modelTiers.map(candidate => (
                        <MenuItem key={candidate.id} value={candidate.id}>
                            {candidate.label}
                        </MenuItem>
                    ))}
                </Select>
                {tier && (
                    <>
                        <Command text={serveCommand(tier)} testId="serve-command" />
                        <Typography color="text.secondary">{tier.note}</Typography>
                    </>
                )}
            </Step>

            <Step number={3} title={t("setup.llamacpp.connect")}>
                {!found && (
                    <Typography color="text.secondary" data-testid="server-watch">
                        {t("setup.llamacpp.waiting")}
                    </Typography>
                )}
                {found && (
                    <Alert
                        severity="success"
                        action={
                            <Button
                                color="success"
                                size="small"
                                onClick={() => onFound(found.url)}
                                data-testid="use-server"
                            >
                                {t("setup.llamacpp.connect")}
                            </Button>
                        }
                        data-testid="server-watch"
                    >
                        {t("setup.llamacpp.running", {
                            models: found.models.map(model => model.alias ?? model.id).join(", "),
                            url: found.url
                        })}
                    </Alert>
                )}
            </Step>
        </Stack>
    );
};

const Step: React.FunctionComponent<{number: number; title: string; children: ReactNode}> = ({
    number,
    title,
    children
}) => (
    <Stack spacing={1}>
        <Typography variant="h6">{`${number}. ${title}`}</Typography>
        {children}
    </Stack>
);

/** A command line with a button that copies it, since typing it is the one thing that goes wrong. */
const Command: React.FunctionComponent<{text: string; testId: string}> = ({text, testId}) => {
    const [copied, setCopied] = useState(false);
    const {t} = useTranslation();
    useEffect(() => {
        if (!copied) {
            return;
        }
        const timer = setTimeout(() => setCopied(false), 2000);
        return () => clearTimeout(timer);
    }, [copied]);

    return (
        <Stack
            direction="row"
            spacing={1}
            sx={{alignItems: "center", bgcolor: "action.hover", borderRadius: 1, pl: 1.5, pr: 0.5, py: 0.5}}
        >
            <Typography
                component="code"
                // The bare monospace keyword is Courier New on Windows.
                sx={{fontFamily: '"Cascadia Mono", Consolas, Menlo, monospace', fontSize: "0.875rem", flexGrow: 1}}
                data-testid={testId}
            >
                {/* Each argument wraps as a whole, since a hyphen split in the middle of a flag reads wrong. */}
                {text.split(" ").map((word, index) => (
                    <Fragment key={index}>
                        {index > 0 && " "}
                        <span style={{whiteSpace: "nowrap"}}>{word}</span>
                    </Fragment>
                ))}
            </Typography>
            <Tooltip title={copied ? t("common.copied") : t("common.copy")}>
                <IconButton
                    size="small"
                    onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
                    aria-label={t("setup.llamacpp.copyCommand")}
                >
                    {copied && <CheckIcon fontSize="small" />}
                    {!copied && <CopyIcon fontSize="small" />}
                </IconButton>
            </Tooltip>
        </Stack>
    );
};

/** Polls llama.cpp's usual ports until one answers with a model, then keeps that answer. */
const useServerWatch = (): {url: string; models: LocalModel[]} | undefined => {
    const [found, setFound] = useState<{url: string; models: LocalModel[]}>();
    useEffect(() => {
        if (found) {
            return;
        }
        const controller = new AbortController();
        const look = () => {
            for (const url of llamacppServer.defaultUrls) {
                llamacppServer.probe(url, controller.signal).then(
                    models => setFound(previous => previous ?? {url, models}),
                    () => undefined
                );
            }
        };
        look();
        const timer = setInterval(look, pollIntervalMs);
        return () => {
            clearInterval(timer);
            controller.abort();
        };
    }, [found]);
    return found;
};
