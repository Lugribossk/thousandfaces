import {
    Alert,
    Box,
    Button,
    Card,
    CardActions,
    CardContent,
    CircularProgress,
    DialogContent,
    Divider,
    MenuItem,
    Stack,
    Typography
} from "@mui/material";
import {Fragment, type ReactNode, useState} from "react";

import {defaultUserName, resolveMacros} from "../data/macros.ts";
import {useLlm} from "../llm/LlmProvider.ts";
import {
    type CharacterSuggestion,
    maxCharacterSuggestionCount,
    reviseCharacter,
    suggestCharacters
} from "../llm/characterCreator.ts";
import {CardHeader} from "../ui/CardHeader.tsx";
import {DialogWithClose} from "../ui/DialogWithClose.tsx";
import {Select} from "../ui/form/Select.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {SparklesIcon} from "../ui/icons/Icons.tsx";

import {MessageText} from "./MessageText.tsx";

const counts = Array.from({length: maxCharacterSuggestionCount}, (_, i) => String(i + 1));

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

type Props = {
    /** Called with the chosen suggestion; the dialog is closed by the caller. */
    onUse: (suggestion: CharacterSuggestion) => void;
    onClose: () => void;
};

/**
 * Lets the model suggest whole characters. Each can be changed with a line of instruction before one is chosen to fill in
 * the character form.
 */
export const CharacterCreatorDialog = ({onUse, onClose}: Props) => {
    const llm = useLlm();
    const [wish, setWish] = useState("");
    const [count, setCount] = useState("2");
    const [suggesting, setSuggesting] = useState(false);
    const [suggestError, setSuggestError] = useState<string | undefined>(undefined);
    const [suggestions, setSuggestions] = useState<CharacterSuggestion[]>([]);

    const suggest = async () => {
        setSuggesting(true);
        setSuggestError(undefined);
        setSuggestions([]);
        try {
            setSuggestions(await suggestCharacters(llm, {wish, count: Number(count)}, setSuggestions));
        } catch (error) {
            setSuggestError(errorText(error));
        } finally {
            setSuggesting(false);
        }
    };

    const replaceSuggestion = (index: number, revised: CharacterSuggestion) =>
        setSuggestions(current => current.map((s, i) => (i === index ? revised : s)));

    return (
        <DialogWithClose title="Create a character" onClose={onClose} maxWidth="md" testId="character-creator">
            <DialogContent>
                <Stack spacing={2}>
                    <Stack direction="row" spacing={1} sx={{alignItems: "flex-start"}}>
                        <TextField
                            label="What kind of character?"
                            helperText="Optional. Every suggestion will follow it."
                            value={wish}
                            onChange={setWish}
                            onSubmit={() => void suggest()}
                            disabled={suggesting}
                            fullWidth
                            testId="character-wish"
                        />
                        <Select
                            label="Suggestions"
                            value={count}
                            onChange={setCount}
                            disabled={suggesting}
                            sx={{minWidth: 110}}
                        >
                            {counts.map(n => (
                                <MenuItem key={n} value={n}>
                                    {n}
                                </MenuItem>
                            ))}
                        </Select>
                        <Button
                            variant="contained"
                            startIcon={<SparklesIcon />}
                            onClick={() => void suggest()}
                            loading={suggesting}
                            sx={{flexShrink: 0}}
                            data-testid="suggest-characters"
                        >
                            {suggestions.length === 0 ? "Suggest" : "Suggest again"}
                        </Button>
                    </Stack>
                    {suggestError && (
                        <Alert severity="error" onClose={() => setSuggestError(undefined)} data-testid="suggest-error">
                            {suggestError}
                        </Alert>
                    )}
                    {suggestions.map((suggestion, index) => (
                        <SuggestionCard
                            // Suggestions have no ids, and a change replaces the one at the same index.
                            key={index}
                            suggestion={suggestion}
                            onRevised={revised => replaceSuggestion(index, revised)}
                            onUse={() => onUse(suggestion)}
                        />
                    ))}
                    {suggesting && (
                        <Stack direction="row" spacing={1} sx={{alignItems: "center"}} data-testid="suggesting">
                            <CircularProgress size={16} />
                            <Typography variant="caption" color="text.secondary">
                                {`Writing character ${Math.min(suggestions.length + 1, Number(count))} of ${count}`}
                            </Typography>
                        </Stack>
                    )}
                </Stack>
            </DialogContent>
        </DialogWithClose>
    );
};

/** One labelled part of the suggestion, its own card section so the dividers between them reach the card's edges. */
const Section = ({label, children}: {label: string; children: ReactNode}) => (
    <CardContent component={Stack} spacing={0.5}>
        <Typography variant="caption" color="text.secondary">
            {label}
        </Typography>
        {children}
    </CardContent>
);

/**
 * The example dialogue as a transcript: "Name: line" rows get a speaker label and the message formatting, and the <START>
 * separators between exchanges become a gap.
 */
const ExampleDialogue = ({text}: {text: string}) => {
    const rows = text
        .split("\n")
        .map(line => line.trim())
        .filter(line => line !== "")
        // A separator before the first exchange would only be a gap.
        .filter((line, index) => index > 0 || line !== "<START>");
    // One grid for the whole transcript, so the speaker column is as wide as the longest name.
    const fullRow = {gridColumn: "1 / -1"};
    return (
        <Box sx={{display: "grid", gridTemplateColumns: "max-content 1fr", columnGap: 1, rowGap: 0.5}}>
            {rows.map((line, index) => {
                if (line === "<START>") {
                    return <Box key={index} sx={{...fullRow, height: 8}} />;
                }
                const match = /^([^:]{1,40}):\s*(.*)$/.exec(line);
                if (!match) {
                    return (
                        <Box key={index} sx={fullRow}>
                            <MessageText text={line} />
                        </Box>
                    );
                }
                return (
                    <Fragment key={index}>
                        <Typography variant="caption" color="text.secondary" sx={{fontWeight: "medium", pt: 0.25}}>
                            {match[1]}
                        </Typography>
                        <MessageText text={match[2]!} />
                    </Fragment>
                );
            })}
        </Box>
    );
};

const SuggestionCard = ({
    suggestion,
    onRevised,
    onUse
}: {
    suggestion: CharacterSuggestion;
    onRevised: (suggestion: CharacterSuggestion) => void;
    onUse: () => void;
}) => {
    const llm = useLlm();
    const [instruction, setInstruction] = useState("");
    const [revising, setRevising] = useState(false);
    const [reviseError, setReviseError] = useState<string | undefined>(undefined);
    const names = {char: suggestion.name, user: defaultUserName};

    const revise = async () => {
        if (instruction.trim() === "") {
            return;
        }
        setRevising(true);
        setReviseError(undefined);
        try {
            onRevised(await reviseCharacter(llm, suggestion, instruction));
            setInstruction("");
        } catch (error) {
            setReviseError(errorText(error));
        } finally {
            setRevising(false);
        }
    };

    return (
        <Card data-testid="character-suggestion">
            <CardHeader title={suggestion.name} />
            <Section label="Prompt">
                <Typography sx={{whiteSpace: "pre-wrap", userSelect: "text"}}>
                    {resolveMacros(suggestion.prompt, names)}
                </Typography>
            </Section>
            {suggestion.scenario !== "" && (
                <>
                    <Divider />
                    <Section label="Scenario">
                        <Typography sx={{whiteSpace: "pre-wrap", userSelect: "text"}}>
                            {resolveMacros(suggestion.scenario, names)}
                        </Typography>
                    </Section>
                </>
            )}
            {suggestion.examples !== "" && (
                <>
                    <Divider />
                    <Section label="Example dialogue">
                        <ExampleDialogue text={resolveMacros(suggestion.examples, names)} />
                    </Section>
                </>
            )}
            {suggestion.greetings.length > 0 && (
                <>
                    <Divider />
                    <Section label={suggestion.greetings.length === 1 ? "Greeting" : "Greetings"}>
                        {suggestion.greetings.map((greeting, index) => (
                            <MessageText key={index} text={resolveMacros(greeting, names)} />
                        ))}
                    </Section>
                </>
            )}
            {reviseError && (
                <CardContent>
                    <Alert severity="error" onClose={() => setReviseError(undefined)}>
                        {reviseError}
                    </Alert>
                </CardContent>
            )}
            <Divider />
            <CardActions sx={{pt: 2}}>
                <TextField
                    placeholder="Describe a change to this character"
                    value={instruction}
                    onChange={setInstruction}
                    onSubmit={() => void revise()}
                    disabled={revising}
                    sx={{flexGrow: 1}}
                    testId="change-instruction"
                />
                <Button
                    variant="outlined"
                    onClick={() => void revise()}
                    loading={revising}
                    disabled={instruction.trim() === ""}
                    data-testid="change-suggestion"
                >
                    Change
                </Button>
                <Button variant="contained" onClick={onUse} disabled={revising} data-testid="use-suggestion">
                    Use this
                </Button>
            </CardActions>
        </Card>
    );
};
