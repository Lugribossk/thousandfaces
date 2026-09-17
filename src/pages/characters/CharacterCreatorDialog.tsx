import {Alert, Button, CircularProgress, DialogContent, Divider, MenuItem, Stack, Typography} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";

import {errorMessage} from "../../data/errors.ts";
import {useDb} from "../../db/useDb.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {
    type CharacterSuggestion,
    maxCharacterSuggestionCount,
    reviseCharacter,
    suggestCharacters
} from "../../prompt/characterCreator.ts";
import {fallbackUserName, resolveMacros} from "../../prompt/macros.ts";
import {CardSection} from "../../ui/CardSection.tsx";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {SuggestionCard} from "../../ui/SuggestionCard.tsx";
import {FieldRow} from "../../ui/form/FieldRow.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {SparklesIcon} from "../../ui/icons/Icons.tsx";
import {ExampleDialogue} from "../../ui/message/ExampleDialogue.tsx";
import {MessageText} from "../../ui/message/MessageText.tsx";
import {useRequestSignal} from "../../ui/useRequestSignal.ts";

const counts = Array.from({length: maxCharacterSuggestionCount}, (_, i) => String(i + 1));

/**
 * Lets the model suggest whole characters. Each can be changed with a line of instruction before one is chosen to fill in
 * the character form.
 */
export const CharacterCreatorDialog: React.FunctionComponent<{
    /** Called with the chosen suggestion; the dialog is closed by the caller. */
    onUse: (suggestion: CharacterSuggestion) => void;
    onClose: () => void;
}> = ({onUse, onClose}) => {
    const db = useDb("setting");
    const llm = useLlm();
    const {language} = db.findUnique(db.query.selectFrom("setting").select("language"));
    const [wish, setWish] = useState("");
    const [count, setCount] = useState("2");
    const [suggesting, setSuggesting] = useState(false);
    const [suggestError, setSuggestError] = useState<string | undefined>(undefined);
    const [suggestions, setSuggestions] = useState<CharacterSuggestion[]>([]);
    const {t} = useTranslation();
    const request = useRequestSignal();

    const suggest = async () => {
        const signal = request.start();
        setSuggesting(true);
        setSuggestError(undefined);
        setSuggestions([]);
        try {
            setSuggestions(
                await suggestCharacters(llm, {wish, count: Number(count), language}, setSuggestions, signal)
            );
        } catch (error) {
            if (!signal.aborted) {
                setSuggestError(errorMessage(error));
            }
        } finally {
            setSuggesting(false);
        }
    };

    const replaceSuggestion = (index: number, revised: CharacterSuggestion) =>
        setSuggestions(current => current.map((s, i) => (i === index ? revised : s)));

    return (
        <DialogWithClose
            title={t("creator.character.title")}
            onClose={onClose}
            maxWidth="md"
            testId="character-creator"
        >
            <DialogContent>
                <Stack spacing={2}>
                    <FieldRow>
                        <TextField
                            label={t("creator.character.wish")}
                            helperText={t("creator.wishHelp")}
                            value={wish}
                            onChange={setWish}
                            onSubmit={() => void suggest()}
                            disabled={suggesting}
                            fullWidth
                            testId="character-wish"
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
                        <Button
                            variant="contained"
                            startIcon={<SparklesIcon />}
                            onClick={() => void suggest()}
                            loading={suggesting}
                            sx={{flexShrink: 0}}
                            data-testid="suggest-characters"
                        >
                            {suggestions.length === 0 ? t("creator.character.suggest") : t("creator.suggestAgain")}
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
                            language={language}
                            onRevised={revised => replaceSuggestion(index, revised)}
                            onUse={() => onUse(suggestion)}
                        />
                    ))}
                    {suggesting && (
                        <Stack direction="row" spacing={1} sx={{alignItems: "center"}} data-testid="suggesting">
                            <CircularProgress size={16} />
                            <Typography variant="caption" color="text.secondary">
                                {t("creator.character.progress", {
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

const CharacterSuggestionCard: React.FunctionComponent<{
    suggestion: CharacterSuggestion;
    language: string;
    onRevised: (suggestion: CharacterSuggestion) => void;
    onUse: () => void;
}> = ({suggestion, language, onRevised, onUse}) => {
    const llm = useLlm();
    const {t} = useTranslation();
    // Characters are not made for one persona, so the preview uses the plain name.
    const names = {char: suggestion.name, user: fallbackUserName};

    return (
        <SuggestionCard
            title={suggestion.name}
            changePlaceholder={t("creator.character.changePlaceholder")}
            onRevise={async (instruction, signal) =>
                onRevised(await reviseCharacter(llm, suggestion, instruction, language, signal))
            }
            onUse={onUse}
            testId="character-suggestion"
        >
            <CardSection label={t("character.fields.prompt")}>
                <Typography sx={{whiteSpace: "pre-wrap", userSelect: "text"}}>
                    {resolveMacros(suggestion.prompt, names)}
                </Typography>
            </CardSection>
            {suggestion.scenario !== "" && (
                <>
                    <Divider />
                    <CardSection label={t("character.fields.scenario")}>
                        <Typography sx={{whiteSpace: "pre-wrap", userSelect: "text"}}>
                            {resolveMacros(suggestion.scenario, names)}
                        </Typography>
                    </CardSection>
                </>
            )}
            {suggestion.examples !== "" && (
                <>
                    <Divider />
                    <CardSection label={t("character.fields.examples")}>
                        <ExampleDialogue text={resolveMacros(suggestion.examples, names)} />
                    </CardSection>
                </>
            )}
            {suggestion.greetings.length > 0 && (
                <>
                    <Divider />
                    <CardSection label={t("character.fields.greeting", {count: suggestion.greetings.length})}>
                        {suggestion.greetings.map((greeting, index) => (
                            <MessageText key={index} text={resolveMacros(greeting, names)} />
                        ))}
                    </CardSection>
                </>
            )}
        </SuggestionCard>
    );
};
