import {
    Alert,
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
import {useState} from "react";

import {defaultUserName, resolveMacros} from "../data/macros.ts";
import {useLlm} from "../llm/LlmProvider.ts";
import {
    maxSuggestionCount,
    reviseScenario,
    type ScenarioInput,
    type ScenarioSuggestion,
    suggestScenarios
} from "../llm/scenarioCreator.ts";
import {CardHeader} from "../ui/CardHeader.tsx";
import {DialogWithClose} from "../ui/DialogWithClose.tsx";
import {Checkbox} from "../ui/form/Checkbox.tsx";
import {Select} from "../ui/form/Select.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {SparklesIcon} from "../ui/icons/Icons.tsx";

import {MessageText} from "./MessageText.tsx";

const counts = Array.from({length: maxSuggestionCount}, (_, i) => String(i + 1));

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

type Props = {
    input: ScenarioInput;
    /** Called with the chosen suggestion; the dialog is closed by the caller. */
    onUse: (suggestion: ScenarioSuggestion) => void;
    onClose: () => void;
};

/**
 * Lets the model suggest opening scenarios for the character. Each can be changed with a line of instruction before
 * one is chosen to fill in the new conversation's scenario, greeting and name.
 */
export const ScenarioCreatorDialog = ({input, onUse, onClose}: Props) => {
    const llm = useLlm();
    const [wish, setWish] = useState("");
    const [count, setCount] = useState("3");
    const [useMemories, setUseMemories] = useState(true);
    const [suggesting, setSuggesting] = useState(false);
    const [suggestError, setSuggestError] = useState<string | undefined>(undefined);
    const [suggestions, setSuggestions] = useState<ScenarioSuggestion[]>([]);

    const effectiveInput: ScenarioInput = useMemories ? input : {...input, memories: []};

    const suggest = async () => {
        setSuggesting(true);
        setSuggestError(undefined);
        setSuggestions([]);
        try {
            setSuggestions(await suggestScenarios(llm, effectiveInput, {wish, count: Number(count)}, setSuggestions));
        } catch (error) {
            setSuggestError(errorText(error));
        } finally {
            setSuggesting(false);
        }
    };

    const replaceSuggestion = (index: number, revised: ScenarioSuggestion) =>
        setSuggestions(current => current.map((s, i) => (i === index ? revised : s)));

    return (
        <DialogWithClose title="Create a scenario" onClose={onClose} maxWidth="md" testId="scenario-creator">
            <DialogContent>
                <Stack spacing={2}>
                    <Stack direction="row" spacing={1} sx={{alignItems: "flex-start"}}>
                        <TextField
                            label="What should the scenario be about?"
                            helperText="Optional. Every suggestion will follow it."
                            value={wish}
                            onChange={setWish}
                            onSubmit={() => void suggest()}
                            disabled={suggesting}
                            fullWidth
                            testId="scenario-wish"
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
                    </Stack>
                    <Stack direction="row" spacing={2} sx={{alignItems: "center"}}>
                        {input.memories.length > 0 && (
                            <Checkbox
                                label={`Include what ${input.character.name} remembers`}
                                value={useMemories}
                                onChange={setUseMemories}
                                disabled={suggesting}
                                testId="scenario-use-memories"
                            />
                        )}
                        <Button
                            variant="contained"
                            startIcon={<SparklesIcon />}
                            onClick={() => void suggest()}
                            loading={suggesting}
                            sx={{ml: "auto"}}
                            data-testid="suggest-scenarios"
                        >
                            {suggestions.length === 0 ? "Suggest scenarios" : "Suggest again"}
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
                            input={effectiveInput}
                            onRevised={revised => replaceSuggestion(index, revised)}
                            onUse={() => onUse(suggestion)}
                        />
                    ))}
                    {suggesting && (
                        <Stack direction="row" spacing={1} sx={{alignItems: "center"}} data-testid="suggesting">
                            <CircularProgress size={16} />
                            <Typography variant="caption" color="text.secondary">
                                {`Writing scenario ${Math.min(suggestions.length + 1, Number(count))} of ${count}`}
                            </Typography>
                        </Stack>
                    )}
                </Stack>
            </DialogContent>
        </DialogWithClose>
    );
};

const SuggestionCard = ({
    suggestion,
    input,
    onRevised,
    onUse
}: {
    suggestion: ScenarioSuggestion;
    input: ScenarioInput;
    onRevised: (suggestion: ScenarioSuggestion) => void;
    onUse: () => void;
}) => {
    const llm = useLlm();
    const [instruction, setInstruction] = useState("");
    const [revising, setRevising] = useState(false);
    const [reviseError, setReviseError] = useState<string | undefined>(undefined);

    const revise = async () => {
        if (instruction.trim() === "") {
            return;
        }
        setRevising(true);
        setReviseError(undefined);
        try {
            onRevised(await reviseScenario(llm, input, suggestion, instruction));
            setInstruction("");
        } catch (error) {
            setReviseError(errorText(error));
        } finally {
            setRevising(false);
        }
    };

    return (
        <Card data-testid="scenario-suggestion">
            <CardHeader title={suggestion.title} />
            <CardContent>
                <Typography sx={{userSelect: "text"}}>{suggestion.scenario}</Typography>
            </CardContent>
            <Divider />
            <CardContent component={Stack} spacing={0.5}>
                <Typography variant="caption" color="text.secondary">
                    Opening message
                </Typography>
                <MessageText
                    text={resolveMacros(suggestion.opening, {char: input.character.name, user: defaultUserName})}
                />
            </CardContent>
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
                    placeholder="Describe a change to this scenario"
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
