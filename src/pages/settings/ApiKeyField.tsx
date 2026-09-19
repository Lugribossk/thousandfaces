import {IconButton, InputAdornment, Tooltip} from "@mui/material";
import React, {useEffect, useState} from "react";
import {useTranslation} from "react-i18next";

import {apiKeyIsUnreadable, storeApiKey} from "../../llm/apiKeys.ts";
import {TextField} from "../../ui/form/TextField.tsx";
import {XIcon} from "../../ui/icons/Icons.tsx";

/**
 * The API key of a saved connection. The key is stored encrypted and cannot be read back into the field, so this one
 * starts empty and writes what is typed into it when the field is left. What is already stored shows as helper text,
 * including when it was encrypted on another machine and this one cannot read it.
 */
export const ApiKeyField: React.FunctionComponent<{
    stored: string | null;
    onChange: (stored: string | null) => void;
}> = ({stored, onChange}) => {
    const {t} = useTranslation();
    const [typed, setTyped] = useState("");
    const [unreadable, setUnreadable] = useState(false);

    useEffect(() => {
        let showing = true;
        void apiKeyIsUnreadable(stored).then(result => {
            if (showing) {
                setUnreadable(result);
            }
        });
        return () => {
            showing = false;
        };
    }, [stored]);

    const save = () => {
        if (typed.trim() === "") {
            return;
        }
        void storeApiKey(typed.trim()).then(value => {
            setTyped("");
            onChange(value);
        });
    };

    let helperText = t("settings.connections.apiKeyNone");
    if (unreadable) {
        helperText = t("settings.connections.apiKeyUnreadable");
    } else if (stored !== null) {
        helperText = t("settings.connections.apiKeySaved");
    }

    return (
        <TextField
            label={t("settings.connections.apiKey")}
            value={typed}
            onChange={setTyped}
            onBlur={save}
            onSubmit={save}
            type="password"
            fullWidth
            error={unreadable}
            helperText={helperText}
            testId="connection-api-key"
            slotProps={{
                input: {
                    endAdornment: stored !== null && (
                        <InputAdornment position="end">
                            <Tooltip title={t("settings.connections.apiKeyRemove")}>
                                <IconButton
                                    // Keeps the focus, so leaving the field does not save what was typed on the way
                                    // to removing the key.
                                    onMouseDown={event => event.preventDefault()}
                                    onClick={() => {
                                        setTyped("");
                                        onChange(null);
                                    }}
                                    data-testid="remove-api-key"
                                >
                                    <XIcon />
                                </IconButton>
                            </Tooltip>
                        </InputAdornment>
                    )
                }
            }}
        />
    );
};
