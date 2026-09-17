import {IconButton, InputAdornment} from "@mui/material";
import React from "react";
import {useTranslation} from "react-i18next";

import {SearchIcon, XIcon} from "../icons/Icons.tsx";

import {TextField} from "./TextField.tsx";

/** A compact search box filtering a list as the user types, with a clear button once it has text. */
export const SearchField: React.FunctionComponent<{
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    /** For a page whose main purpose is the list being filtered, so typing can start right away. */
    autoFocus?: boolean;
    testId?: string;
}> = ({value, onChange, placeholder, autoFocus = false, testId}) => {
    const {t} = useTranslation();
    return (
        <TextField
            value={value}
            onChange={onChange}
            size="small"
            placeholder={placeholder}
            autoFocus={autoFocus}
            testId={testId}
            sx={{width: 320}}
            slotProps={{
                input: {
                    startAdornment: (
                        <InputAdornment position="start">
                            <SearchIcon fontSize="small" />
                        </InputAdornment>
                    ),
                    // Kept in the tree while empty so the text does not shift when the button appears.
                    endAdornment: (
                        <InputAdornment position="end">
                            <IconButton
                                size="small"
                                onClick={() => onChange("")}
                                aria-label={t("common.clear")}
                                sx={{visibility: value === "" ? "hidden" : "visible", color: "text.secondary"}}
                                data-testid={testId && `${testId}-clear`}
                            >
                                <XIcon fontSize="inherit" />
                            </IconButton>
                        </InputAdornment>
                    )
                }
            }}
        />
    );
};
