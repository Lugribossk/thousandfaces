import {Checkbox as MuiCheckbox, type CheckboxProps as MuiCheckboxProps, FormControlLabel} from "@mui/material";
import type {ReactNode} from "react";

export type CheckboxProps = Omit<MuiCheckboxProps, "checked" | "onChange"> & {
    value: boolean;
    onChange: (value: boolean) => void;
    /** Clicking the label toggles too. */
    label?: ReactNode;
    /** Goes on the input element itself, which is what tests click. */
    testId?: string;
};

/** Mui's Checkbox with its label and the checked state itself in onChange, which is what useForm's fields expect. */
export const Checkbox = ({value, onChange, label, testId, disabled, ...props}: CheckboxProps) => (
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
