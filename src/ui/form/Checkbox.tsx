import {Checkbox as MuiCheckbox, type CheckboxProps as MuiCheckboxProps, FormControlLabel} from "@mui/material";
import React, {type ReactNode} from "react";

type CheckboxProps = Omit<MuiCheckboxProps, "checked" | "onChange"> & {
    value: boolean;
    onChange: (value: boolean) => void;
    /** Clicking the label toggles too. */
    label?: ReactNode;
    /** Goes on the input element itself, which is what tests click. */
    testId?: string;
};

/** Mui's Checkbox with its label and the checked state itself in onChange, which is what useForm's fields expect. */
export const Checkbox: React.FunctionComponent<CheckboxProps> = ({
    value,
    onChange,
    label,
    testId,
    disabled,
    ...props
}) => (
    <FormControlLabel
        label={label}
        disabled={disabled}
        control={
            <MuiCheckbox
                {...props}
                checked={value}
                onChange={event => onChange(event.target.checked)}
                slotProps={{input: {"data-testid": testId} as object}}
            />
        }
    />
);
