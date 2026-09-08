import {Card, CardContent, IconButton, Stack, Tooltip} from "@mui/material";
import type {Selectable} from "kysely";
import {useState} from "react";

import {useDb} from "../../db/DatabaseProvider.ts";
import type {ModelProfile} from "../../db/schema.ts";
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
export const ModelProfileCard = ({profile}: {profile: Selectable<ModelProfile>}) => {
    const db = useDb("modelProfile");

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
