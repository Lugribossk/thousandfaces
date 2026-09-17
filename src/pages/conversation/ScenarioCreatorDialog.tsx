import {
    Alert,
    Button,
    CardContent,
    CircularProgress,
    DialogContent,
    Divider,
    MenuItem,
    Stack,
    Typography
} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";

import {errorMessage} from "../../data/errors.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {resolveMacros} from "../../prompt/macros.ts";
import {
    maxSuggestionCount,
    reviseScenario,
    type ScenarioInput,
    type ScenarioSuggestion,
    suggestScenarios
} from "../../prompt/scenarioCreator.ts";
import {CardSection} from "../../ui/CardSection.tsx";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {SuggestionCard} from "../../ui/SuggestionCard.tsx";
import {Checkbox} from "../../ui/form/Checkbox.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {SparklesIcon} from "../../ui/icons/Icons.tsx";
import {MessageText} from "../../ui/message/MessageText.tsx";
import {useRequestSignal} from "../../ui/useRequestSignal.ts";

const counts = Array.from({length: maxSuggestionCount}, (_, i) => String(i + 1));

/**
 * Lets the model suggest opening scenarios for the character. Each can be changed with a line of instruction before
 * one is chosen to fill in the new conversation's scenario, greeting and name.
 */
export const ScenarioCreatorDialog: React.FunctionComponent<{
    input: ScenarioInput;
    language: string;
    /** Called with the chosen suggestion; the dialog is closed by the caller. */
    onUse: (suggestion: ScenarioSuggestion) => void;
    onClose: () => void;
}> = ({input, language, onUse, onClose}) => {
    const llm = useLlm();
    const [wish, setWish] = useState("");
    const [count, setCount] = useState("3");
    const [useMemories, setUseMemories] = useState(true);
    const [suggesting, setSuggesting] = useState(false);
    const [suggestError, setSuggestError] = useState<string | undefined>(undefined);
    const [suggestions, setSuggestions] = useState<ScenarioSuggestion[]>([]);
    const {t} = useTranslation();
    const request = useRequestSignal();

    const effectiveInput: ScenarioInput = useMemories ? input : {...input, memories: []};

    const suggest = async () => {
        const signal = request.start();
        setSuggesting(true);
        setSuggestError(undefined);
        setSuggestions([]);
        try {
            setSuggestions(
                await suggestScenarios(
                    llm,
                    effectiveInput,
                    {wish, count: Number(count), language},
                    setSuggestions,
                    signal
                )
            );
        } catch (error) {
            if (!signal.aborted) {
                setSuggestError(errorMessage(error));
            }
        } finally {
            setSuggesting(false);
        }
    };

    const replaceSuggestion = (index: number, revised: ScenarioSuggestion) =>
        setSuggestions(current => current.map((s, i) => (i === index ? revised : s)));

    return (
        <DialogWithClose title={t("creator.scenario.title")} onClose={onClose} maxWidth="md" testId="scenario-creator">
            <DialogContent>
                <Stack spacing={2}>
                    <Stack direction="row" spacing={1} sx={{alignItems: "flex-start"}}>
                        <TextField
                            label={t("creator.scenario.wish")}
                            helperText={t("creator.wishHelp")}
                            value={wish}
                            onChange={setWish}
                            onSubmit={() => void suggest()}
                            disabled={suggesting}
                            fullWidth
                            testId="scenario-wish"
                        />
                        <Select
                            label={t("creator.count")}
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
                                label={t("creator.scenario.includeMemories", {name: input.character.name})}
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
                            {suggestions.length === 0 ? t("creator.scenario.suggest") : t("creator.suggestAgain")}
                        </Button>
                    </Stack>
                    {suggestError && (
                        <Alert severity="error" onClose={() => setSuggestError(undefined)} data-testid="suggest-error">
                            {suggestError}
                        </Alert>
                    )}
                    {suggestions.map((suggestion, index) => (
                        <ScenarioSuggestionCard
                            // Suggestions have no ids, and a change replaces the one at the same index.
                            key={index}
                            suggestion={suggestion}
                            input={effectiveInput}
                            language={language}
                            onRevised={revised => replaceSuggestion(index, revised)}
                            onUse={() => onUse(suggestion)}
                        />
                    ))}
                    {suggesting && (
                        <Stack direction="row" spacing={1} sx={{alignItems: "center"}} data-testid="suggesting">
                            <CircularProgress size={16} />
                            <Typography variant="caption" color="text.secondary">
                                {t("creator.scenario.progress", {
                                    current: Math.min(suggestions.length + 1, Number(count)),
                                    total: count
                                })}
                            </Typography>
                        </Stack>
                    )}
                </Stack>
            </DialogContent>
        </DialogWithClose>
    );
};

const ScenarioSuggestionCard: React.FunctionComponent<{
    suggestion: ScenarioSuggestion;
    input: ScenarioInput;
    language: string;
    onRevised: (suggestion: ScenarioSuggestion) => void;
    onUse: () => void;
}> = ({suggestion, input, language, onRevised, onUse}) => {
    const llm = useLlm();
    const {t} = useTranslation();

    return (
        <SuggestionCard
            title={suggestion.title}
            changePlaceholder={t("creator.scenario.changePlaceholder")}
            onRevise={async (instruction, signal) =>
                onRevised(await reviseScenario(llm, input, suggestion, instruction, language, signal))
            }
            onUse={onUse}
            testId="scenario-suggestion"
        >
            <CardContent>
                <Typography sx={{userSelect: "text"}}>{suggestion.scenario}</Typography>
            </CardContent>
            <Divider />
            <CardSection label={t("creator.scenario.opening")}>
                <MessageText
                    text={resolveMacros(suggestion.opening, {char: input.character.name, user: input.user.name})}
                />
            </CardSection>
        </SuggestionCard>
    );
};
