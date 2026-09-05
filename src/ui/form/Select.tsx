import {
    FormControl,
    InputLabel,
    Select as MuiSelect,
    type SelectProps as MuiSelectProps,
    Typography
} from "@mui/material";
import {Children, isValidElement, type ReactElement, type ReactNode} from "react";

export type SelectProps = Omit<MuiSelectProps<string>, "value" | "onChange"> & {
    value: string;
    onChange: (value: string) => void;
    /** Shown while the value is empty. */
    placeholder?: string;
    /** Goes on the element showing the value, which is what tests click. */
    testId?: string;
};

/** Mui's Select with the value itself in onChange and a placeholder for an empty value. */
export const Select = ({
    value,
    onChange,
    children,
    label,
    placeholder,
    testId,
    disabled,
    sx,
    ...props
}: SelectProps) => {
    // The selected item's own content, since a custom renderValue replaces Mui's lookup for every value.
    const labelOf = (selected: string): ReactNode =>
        Children.toArray(children).find(
            (child): child is ReactElement<{value: string; children: ReactNode}> =>
                isValidElement<{value: string}>(child) && child.props.value === selected
        )?.props.children ?? selected;

    return (
        <FormControl size="small" disabled={disabled} sx={sx}>
            {label && <InputLabel shrink={!!placeholder || undefined}>{label}</InputLabel>}
            <MuiSelect
                {...props}
                value={value}
                onChange={event => onChange(event.target.value)}
                label={label}
                displayEmpty={!!placeholder}
                notched={!!placeholder || undefined}
                renderValue={selected =>
                    selected === "" ? <Typography color="text.secondary">{placeholder}</Typography> : labelOf(selected)
                }
                SelectDisplayProps={{"data-testid": testId} as object}
            >
                {children}
            </MuiSelect>
        </FormControl>
    );
};
