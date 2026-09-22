import {
    Alert,
    Button,
    FormControlLabel,
    IconButton,
    MenuItem,
    Radio,
    RadioGroup,
    Stack,
    Tooltip,
    Typography
} from "@mui/material";
import type {Selectable} from "kysely";
import React, {useRef, useState} from "react";
import {useTranslation} from "react-i18next";

import {errorMessage} from "../../data/errors.ts";
import type {Character} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import type {PickedFile} from "../../electron/api.ts";
import type {Voice} from "../../llm/tts/ResolvedTts.ts";
import {useActiveTtsStore} from "../../llm/tts/useActiveTts.ts";
import {useTts} from "../../llm/tts/useTts.ts";
import {
    formatVoiceInstructions,
    parseVoiceInstructions,
    type VoiceAttributeGroup,
    voiceAttributeGroups,
    voiceAttributes
} from "../../llm/tts/voiceDesign.ts";
import {maxSampleSeconds, toVoiceSampleWav} from "../../llm/tts/wav.ts";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {AudioLinesIcon, PlayIcon, Trash2Icon} from "../../ui/icons/Icons.tsx";
import {useRequestSignal} from "../../ui/useRequestSignal.ts";

type VoiceMode = Selectable<Character>["voiceMode"];

const audioFileFilters = [{name: "Audio", extensions: ["wav", "mp3", "flac", "ogg", "opus", "m4a", "aac", "webm"]}];

/** The voice attributes as one select per group, saved into the form as the comma list the server takes. */
const VoiceDesigner: React.FunctionComponent<{
    instructions: string;
    onChange: (instructions: string) => void;
    disabled: boolean;
}> = ({instructions, onChange, disabled}) => {
    const {t} = useTranslation();
    const design = parseVoiceInstructions(instructions);
    const pick = (group: VoiceAttributeGroup, value: string) =>
        onChange(formatVoiceInstructions({...design, [group]: value || undefined}));

    return (
        <Stack direction="row" spacing={1} useFlexGap sx={{flexWrap: "wrap"}} data-testid="voice-designer">
            {voiceAttributeGroups.map(group => (
                <Select
                    key={group}
                    label={t(`character.voice.attributes.${group}`)}
                    value={design[group] ?? ""}
                    onChange={value => pick(group, value)}
                    disabled={disabled}
                    sx={{minWidth: 160}}
                    testId={`voice-${group}`}
                >
                    <MenuItem value="">{t("character.voice.unset")}</MenuItem>
                    {voiceAttributes[group].map(value => (
                        <MenuItem key={value} value={value}>
                            {value}
                        </MenuItem>
                    ))}
                </Select>
            ))}
        </Stack>
    );
};

/** The character's clip and what can be done with it, shared between the editor and the card it is dropped on. */
export type VoiceSampleState = {
    sample: {id: string; name: string; transcript: string; durationSeconds: number} | undefined;
    working: "picking" | "transcribing" | undefined;
    error: string | undefined;
    clearError: () => void;
    /** Stores the file as the clip, replacing the old one, and drafts its transcript when the server can. */
    takeClip: (file: PickedFile) => Promise<void>;
    /** Asks for a file to take as the clip. */
    pickClip: () => Promise<void>;
    transcribe: () => Promise<void>;
    setTranscript: (transcript: string) => void;
    remove: () => void;
};

/**
 * The clip a character's voice is cloned from, stored as soon as it is picked like the images are, with its transcript
 * drafted by the server when it can transcribe. Without a character id there is nothing to attach a clip to, so every
 * action is a no-op.
 */
export const useVoiceSample = (characterId: string | undefined): VoiceSampleState => {
    const db = useDb("voiceSample");
    const activeTts = useActiveTtsStore();
    const signal = useRequestSignal();
    const [working, setWorking] = useState<"picking" | "transcribing" | undefined>(undefined);
    const [error, setError] = useState<string | undefined>(undefined);
    const {t} = useTranslation();

    const sample = characterId
        ? db.findOne(
              db.query
                  .selectFrom("voiceSample")
                  .select(["id", "name", "transcript", "durationSeconds"])
                  .where("characterId", "=", characterId)
          )
        : undefined;

    /** Asks the server what the clip says and puts that in as the transcript to correct. */
    const transcribeSample = async (sampleId: string) => {
        const {resolved} = await activeTts.resolveActive(signal.start());
        if (!resolved.transcribe) {
            throw new Error(t("character.voice.noTranscription"));
        }
        const {data} = db.findUnique(db.query.selectFrom("voiceSample").select("data").where("id", "=", sampleId));
        const transcript = await resolved.transcribe(data, signal.start());
        db.run(db.query.updateTable("voiceSample").set({transcript}).where("id", "=", sampleId));
    };

    // Kept in a ref as well, since a second click in the same render would not see the state change yet.
    const busy = useRef(false);
    const run = async (step: "picking" | "transcribing", action: () => Promise<void>) => {
        if (!characterId || busy.current) {
            return;
        }
        busy.current = true;
        setWorking(step);
        setError(undefined);
        try {
            await action();
        } catch (cause) {
            setError(errorMessage(cause));
        } finally {
            busy.current = false;
            setWorking(undefined);
        }
    };

    /** Converts the file, replaces the stored clip with it and drafts the transcript. */
    const storeClip = async (file: PickedFile) => {
        const {wav, durationSeconds} = await toVoiceSampleWav(file.data);
        using tx = db.transaction();
        db.run(db.query.deleteFrom("voiceSample").where("characterId", "=", characterId!));
        const {id} = db.run(
            db.query
                .insertInto("voiceSample")
                .values({characterId: characterId!, name: file.name, data: wav, durationSeconds})
                .returning("id")
        );
        tx.commit();
        // A transcript the server cannot give is left for the user to type, which is not a failure of the clip.
        await transcribeSample(id).catch((cause: unknown) => setError(errorMessage(cause)));
    };

    const takeClip = (file: PickedFile) => run("picking", () => storeClip(file));

    const pickClip = () =>
        run("picking", async () => {
            const file = await window.files.openFile({
                title: t("character.voice.chooseClipDialogTitle"),
                filters: audioFileFilters
            });
            if (file) {
                await storeClip(file);
            }
        });

    return {
        sample,
        working,
        error,
        clearError: () => setError(undefined),
        takeClip,
        pickClip,
        transcribe: () => run("transcribing", () => (sample ? transcribeSample(sample.id) : Promise.resolve())),
        setTranscript: transcript => {
            if (sample) {
                db.run(db.query.updateTable("voiceSample").set({transcript}).where("id", "=", sample.id));
            }
        },
        remove: () => {
            if (sample) {
                db.run(db.query.deleteFrom("voiceSample").where("id", "=", sample.id));
            }
        }
    };
};

/** The clip with its transcript to correct, and the buttons to replace and transcribe it. */
const VoiceSampleEditor: React.FunctionComponent<{state: VoiceSampleState; disabled: boolean}> = ({
    state: {sample, working, error, clearError, pickClip, transcribe, setTranscript, remove},
    disabled
}) => {
    const {t} = useTranslation();

    return (
        <Stack spacing={1} data-testid="voice-sample">
            {sample && (
                <Stack direction="row" spacing={1} sx={{alignItems: "center"}}>
                    <AudioLinesIcon />
                    <Typography sx={{flexGrow: 1}} data-testid="voice-sample-name">
                        {t("character.voice.clip", {name: sample.name, seconds: Math.round(sample.durationSeconds)})}
                    </Typography>
                    <Tooltip title={t("character.voice.removeClip")}>
                        <span>
                            <IconButton
                                onClick={remove}
                                disabled={disabled || working !== undefined}
                                data-testid="voice-remove-clip"
                            >
                                <Trash2Icon />
                            </IconButton>
                        </span>
                    </Tooltip>
                </Stack>
            )}
            {sample && (
                <TextField
                    label={t("character.voice.transcript")}
                    helperText={t("character.voice.transcriptHelp")}
                    value={sample.transcript}
                    onChange={setTranscript}
                    multiline
                    minRows={2}
                    fullWidth
                    // Also while a new clip is being stored, since its transcript is drafted as part of that.
                    disabled={disabled || working !== undefined}
                    testId="voice-transcript"
                />
            )}
            <Typography variant="caption">{t("character.voice.clipHelp", {seconds: maxSampleSeconds})}</Typography>
            <Stack direction="row" spacing={1}>
                <Button
                    variant="outlined"
                    onClick={() => void pickClip()}
                    loading={working === "picking"}
                    disabled={disabled || working !== undefined}
                    data-testid="voice-choose-clip"
                >
                    {sample ? t("character.voice.replaceClip") : t("character.voice.chooseClip")}
                </Button>
                {sample && (
                    <Button
                        variant="text"
                        onClick={() => void transcribe()}
                        loading={working === "transcribing"}
                        disabled={disabled || working !== undefined}
                        data-testid="voice-transcribe"
                    >
                        {t("character.voice.transcribe")}
                    </Button>
                )}
            </Stack>
            {error && (
                <Alert severity="error" onClose={clearError} data-testid="voice-sample-error">
                    {error}
                </Alert>
            )}
        </Stack>
    );
};

/** Speaks a fixed line in the voice as it is set up right now, through the active text-to-speech connection. */
const VoicePreview: React.FunctionComponent<{voice: () => Voice; disabled: boolean}> = ({voice, disabled}) => {
    const tts = useTts();
    const signal = useRequestSignal();
    const [speaking, setSpeaking] = useState(false);
    const [error, setError] = useState<string | undefined>(undefined);
    const {t, i18n} = useTranslation();

    const preview = async () => {
        setSpeaking(true);
        setError(undefined);
        try {
            // The sentence is translated, so the server is told the UI language it is in.
            await tts.preview(t("character.voice.previewText"), i18n.language, voice(), signal.start());
        } catch (cause) {
            setError(errorMessage(cause));
        } finally {
            setSpeaking(false);
        }
    };

    return (
        <Stack spacing={1}>
            <Button
                variant="outlined"
                startIcon={<PlayIcon />}
                onClick={() => void preview()}
                loading={speaking}
                disabled={disabled}
                sx={{alignSelf: "flex-start"}}
                data-testid="voice-preview"
            >
                {t("character.voice.preview")}
            </Button>
            {error && (
                <Alert severity="error" onClose={() => setError(undefined)} data-testid="voice-preview-error">
                    {error}
                </Alert>
            )}
        </Stack>
    );
};

/**
 * How the character sounds when replies are read aloud: nothing in particular, a voice designed from attributes, or one
 * cloned from a clip. The mode and the description are form fields saved with the character; the clip is stored as it is
 * picked, so it needs a saved character.
 */
export const VoiceSection: React.FunctionComponent<{
    characterId: string | undefined;
    mode: VoiceMode;
    onModeChange: (mode: VoiceMode) => void;
    instructions: string;
    onInstructionsChange: (instructions: string) => void;
    /** From useVoiceSample, held by the page so the card around the section can take a dropped clip too. */
    sample: VoiceSampleState;
    disabled: boolean;
}> = ({characterId, mode, onModeChange, instructions, onInstructionsChange, sample, disabled}) => {
    const db = useDb("setting", "voiceSample");
    const {t} = useTranslation();
    const {activeTtsConnectionId} = db.findUnique(db.query.selectFrom("setting").select("activeTtsConnectionId"));

    /** The voice as the form has it, read when the preview button is pressed. */
    const voice = (): Voice => {
        if (mode === "description" && instructions.trim() !== "") {
            return {kind: "description", instructions: instructions.trim()};
        }
        if (mode === "sample" && characterId) {
            const clip = db.findOne(
                db.query.selectFrom("voiceSample").select(["data", "transcript"]).where("characterId", "=", characterId)
            );
            if (clip && clip.transcript.trim() !== "") {
                return {kind: "sample", wav: clip.data, transcript: clip.transcript.trim()};
            }
        }
        return {kind: "default"};
    };

    return (
        <>
            <RadioGroup value={mode} onChange={(_event, value) => onModeChange(value as VoiceMode)}>
                <FormControlLabel
                    value="description"
                    control={<Radio slotProps={{input: {"data-testid": "voice-mode-description"} as object}} />}
                    label={t("character.voice.modeDescription")}
                    disabled={disabled}
                />
                <FormControlLabel
                    value="sample"
                    control={<Radio slotProps={{input: {"data-testid": "voice-mode-sample"} as object}} />}
                    label={characterId ? t("character.voice.modeSample") : t("character.voice.modeSampleNeedsSave")}
                    disabled={disabled || !characterId}
                />
                <FormControlLabel
                    value="none"
                    control={<Radio slotProps={{input: {"data-testid": "voice-mode-none"} as object}} />}
                    label={t("character.voice.modeNone")}
                    disabled={disabled}
                />
            </RadioGroup>
            {mode === "description" && (
                <>
                    <VoiceDesigner instructions={instructions} onChange={onInstructionsChange} disabled={disabled} />
                    <Typography variant="caption">{t("character.voice.descriptionHelp")}</Typography>
                </>
            )}
            {mode === "sample" && characterId && (
                <>
                    <VoiceSampleEditor state={sample} disabled={disabled} />
                    <Typography variant="caption">{t("character.voice.sampleHelp")}</Typography>
                </>
            )}
            {activeTtsConnectionId !== null && <VoicePreview voice={voice} disabled={disabled} />}
            {activeTtsConnectionId === null && (
                <Typography variant="caption" color="text.secondary" data-testid="voice-no-connection">
                    {t("character.voice.noConnection")}
                </Typography>
            )}
        </>
    );
};
