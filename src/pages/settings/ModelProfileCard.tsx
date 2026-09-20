import {Card, CardContent, IconButton, Stack, Tooltip} from "@mui/material";
import type {Selectable} from "kysely";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";

import type {ModelProfile} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {parseSamplingParams} from "../../prompt/samplingParams.ts";
import {CardHeader} from "../../ui/CardHeader.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {Trash2Icon} from "../../ui/icons/Icons.tsx";

/** Number and JSON fields keep the text being typed locally and only write it to the row once it parses. */
const useParsedField = <T,>(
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

/** Edits a model profile in place. */
export const ModelProfileCard: React.FunctionComponent<{profile: Selectable<ModelProfile>}> = ({profile}) => {
    const db = useDb("modelProfile");
    const {t} = useTranslation();

    const update = (values: Partial<Selectable<ModelProfile>>) =>
        db.run(db.query.updateTable("modelProfile").set(values).where("id", "=", profile.id));
    const temperature = useParsedField(profile.temperature, String, parseTemperature, value =>
        update({temperature: value})
    );
    const samplingParams = useParsedField(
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
                    <Tooltip title={t("settings.profiles.delete")}>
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
                    <TextField
                        label={t("common.name")}
                        value={profile.name}
                        onChange={name => update({name})}
                        fullWidth
                    />
                    <TextField
                        label={t("settings.profiles.pattern")}
                        helperText={t("settings.profiles.patternHelp")}
                        value={profile.pattern}
                        onChange={pattern => update({pattern})}
                        fullWidth
                    />
                    <TextField
                        label={t("settings.profiles.roleplayPrompt")}
                        helperText={t("settings.profiles.roleplayPromptHelp")}
                        value={profile.roleplayPrompt}
                        onChange={roleplayPrompt => update({roleplayPrompt})}
                        multiline
                        minRows={2}
                        maxRows={8}
                        fullWidth
                    />
                    <TextField
                        label={t("conversation.prompts.immersion")}
                        helperText={t("settings.profiles.immersionPromptHelp")}
                        value={profile.immersionPrompt}
                        onChange={immersionPrompt => update({immersionPrompt})}
                        multiline
                        minRows={2}
                        maxRows={8}
                        fullWidth
                    />
                    <TextField
                        label={t("conversation.prompts.thinkingPrefill")}
                        helperText={t("settings.profiles.thinkingPrefillHelp")}
                        value={profile.thinkingPrefill}
                        onChange={thinkingPrefill => update({thinkingPrefill})}
                        multiline
                        minRows={1}
                        maxRows={4}
                        fullWidth
                    />
                    <TextField
                        label={t("settings.profiles.temperature")}
                        helperText={t("settings.profiles.temperatureHelp")}
                        {...temperature}
                        fullWidth
                    />
                    <TextField
                        label={t("settings.profiles.samplingParams")}
                        helperText={t("settings.profiles.samplingParamsHelp")}
                        placeholder="{}"
                        {...samplingParams}
                        fullWidth
                    />
                </Stack>
            </CardContent>
        </Card>
    );
};
