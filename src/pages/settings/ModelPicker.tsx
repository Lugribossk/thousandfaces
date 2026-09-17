import type {Api, Model} from "@earendil-works/pi-ai";
import {Autocomplete, TextField, Typography} from "@mui/material";
import React from "react";
import {useTranslation} from "react-i18next";

/** OpenRouter's names and ids differ enough that we should match on both. */
const matches = (model: Model<Api>, query: string): boolean => {
    const needle = query.trim().toLowerCase();
    return !needle || model.name.toLowerCase().includes(needle) || model.id.toLowerCase().includes(needle);
};

/**
 * Picks one of a hosted provider's models, with a filter box since OpenRouter's catalog runs to hundreds. A model the
 * catalog does not have yet can be typed in by id instead.
 */
export const ModelPicker: React.FunctionComponent<{
    models: readonly Model<Api>[];
    /** The model id, empty when none is picked yet. */
    value: string;
    onChange: (modelId: string) => void;
    disabled?: boolean;
    error?: boolean;
    helperText?: string;
    testId?: string;
    /** Taken so a form field can be spread on, and ignored: the enter key picks the highlighted model. */
    onSubmit?: () => void;
}> = ({models, value, onChange, disabled, error, helperText, testId}) => {
    const {t} = useTranslation();
    return (
        <Autocomplete
            options={models}
            // The id itself stands in for a model the catalog lacks, so what was typed stays in the box.
            value={models.find(model => model.id === value) ?? (value || null)}
            onChange={(_event, picked) => onChange(typeof picked === "string" ? picked.trim() : (picked?.id ?? ""))}
            onInputChange={(_event, text, reason) => {
                if (reason === "input") {
                    onChange(text.trim());
                }
            }}
            disabled={disabled}
            getOptionLabel={model => (typeof model === "string" ? model : model.name)}
            filterOptions={(options, {inputValue}) => options.filter(model => matches(model, inputValue))}
            renderOption={({key, ...props}, model) => (
                <li key={key} {...props}>
                    <div>
                        {model.name}
                        <Typography variant="caption" color="text.secondary" component="div">
                            {model.id}
                        </Typography>
                    </div>
                </li>
            )}
            renderInput={params => (
                <TextField
                    {...params}
                    label={t("settings.connections.model")}
                    placeholder={t("settings.connections.modelPickerPlaceholder")}
                    error={error}
                    helperText={helperText}
                    slotProps={{
                        ...params.slotProps,
                        htmlInput: {...params.slotProps.htmlInput, "data-testid": testId}
                    }}
                />
            )}
            size="small"
            fullWidth
            freeSolo
            autoHighlight
            openOnFocus
        />
    );
};
