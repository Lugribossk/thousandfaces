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

import {errorMessage} from "../data/errors.ts";
import {fallbackUserName, resolveMacros} from "../data/macros.ts";
import {useLlm} from "../llm/LlmProvider.ts";
import {
    type CharacterSuggestion,
    maxCharacterSuggestionCount,
    reviseCharacter,
    suggestCharacters
} from "../prompt/characterCreator.ts";
import {CardSection} from "../ui/CardSection.tsx";
import {DialogWithClose} from "../ui/DialogWithClose.tsx";
import {SuggestionCard} from "../ui/SuggestionCard.tsx";
import {FieldRow} from "../ui/form/FieldRow.tsx";
import {Select} from "../ui/form/Select.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {SparklesIcon} from "../ui/icons/Icons.tsx";
import {ExampleDialogue} from "../ui/message/ExampleDialogue.tsx";
import {MessageText} from "../ui/message/MessageText.tsx";

const counts = Array.from({length: maxCharacterSuggestionCount}, (_, i) => String(i + 1));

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
            setSuggestError(errorMessage(error));
        } finally {
            setSuggesting(false);
        }
    };

    const replaceSuggestion = (index: number, revised: CharacterSuggestion) =>
        setSuggestions(current => current.map((s, i) => (i === index ? revised : s)));

    return (
        <DialogWithClose title="Suggest a character" onClose={onClose} maxWidth="md" testId="character-creator">
            <DialogContent>
                <Stack spacing={2}>
                    <FieldRow>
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
                    </FieldRow>
                    {suggestError && (
                        <Alert severity="error" onClose={() => setSuggestError(undefined)} data-testid="suggest-error">
                            {suggestError}
                        </Alert>
                    )}
                    {suggestions.map((suggestion, index) => (
                        <CharacterSuggestionCard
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

const CharacterSuggestionCard = ({
    suggestion,
    onRevised,
    onUse
}: {
    suggestion: CharacterSuggestion;
    onRevised: (suggestion: CharacterSuggestion) => void;
    onUse: () => void;
}) => {
    const llm = useLlm();
    // Characters are not made for one persona, so the preview uses the plain name.
    const names = {char: suggestion.name, user: fallbackUserName};

    return (
        <SuggestionCard
            title={suggestion.name}
            changePlaceholder="Describe a change to this character"
            onRevise={async instruction => onRevised(await reviseCharacter(llm, suggestion, instruction))}
            onUse={onUse}
            testId="character-suggestion"
        >
            <CardSection label="Prompt">
                <Typography sx={{whiteSpace: "pre-wrap", userSelect: "text"}}>
                    {resolveMacros(suggestion.prompt, names)}
                </Typography>
            </CardSection>
            {suggestion.scenario !== "" && (
                <>
                    <Divider />
                    <CardSection label="Scenario">
                        <Typography sx={{whiteSpace: "pre-wrap", userSelect: "text"}}>
                            {resolveMacros(suggestion.scenario, names)}
                        </Typography>
                    </CardSection>
                </>
            )}
            {suggestion.examples !== "" && (
                <>
                    <Divider />
                    <CardSection label="Example dialogue">
                        <ExampleDialogue text={resolveMacros(suggestion.examples, names)} />
                    </CardSection>
                </>
            )}
            {suggestion.greetings.length > 0 && (
                <>
                    <Divider />
                    <CardSection label={suggestion.greetings.length === 1 ? "Greeting" : "Greetings"}>
                        {suggestion.greetings.map((greeting, index) => (
                            <MessageText key={index} text={resolveMacros(greeting, names)} />
                        ))}
                    </CardSection>
                </>
            )}
        </SuggestionCard>
    );
};
