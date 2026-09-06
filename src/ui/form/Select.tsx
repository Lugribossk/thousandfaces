import {
    FormControl,
    InputLabel,
    Select as MuiSelect,
    type SelectProps as MuiSelectProps,
    Typography
} from "@mui/material";
import {Children, isValidElement, type ReactElement, type ReactNode} from "react";

export type SelectProps<V extends string> = Omit<MuiSelectProps<V>, "value" | "onChange"> & {
    value: V;
    onChange: (value: V) => void;
    /** Shown while the value is empty. */
    placeholder?: string;
    /** Goes on the element showing the value, which is what tests click. */
    testId?: string;
};

/**
 * Mui's Select with the value itself in onChange and a placeholder for an empty value. The value type is inferred from
 * `value`, so a union of literals stays a union; give the empty value a type when the placeholder is shown.
 */
export const Select = <V extends string>({
    value,
    onChange,
    children,
    label,
    placeholder,
    testId,
    disabled,
    sx,
    ...props
}: SelectProps<V>) => {
    // The selected item's own content, since a custom renderValue replaces Mui's lookup for every value.
    const labelOf = (selected: V): ReactNode =>
        Children.toArray(children).find(
            (child): child is ReactElement<{value: V; children: ReactNode}> =>
                isValidElement<{value: V}>(child) && child.props.value === selected
        )?.props.children ?? selected;

    // Mui shows nothing for an empty value unless told to, which a placeholder or an item for that value both call for.
    const showsEmpty =
        !!placeholder ||
        Children.toArray(children).some(child => isValidElement<{value: V}>(child) && child.props.value === "");

    return (
        <FormControl size="small" disabled={disabled} sx={sx}>
            {label && <InputLabel shrink={showsEmpty || undefined}>{label}</InputLabel>}
            <MuiSelect
                {...props}
                value={value}
                onChange={event => onChange(event.target.value as V)}
                label={label}
                displayEmpty={showsEmpty}
                notched={showsEmpty || undefined}
                renderValue={selected =>
                    selected === "" && placeholder ? (
                        <Typography color="text.secondary">{placeholder}</Typography>
                    ) : (
                        // Without a placeholder an empty value is an item like any other, e.g. "the default".
                        labelOf(selected)
                    )
                }
                SelectDisplayProps={{"data-testid": testId} as object}
            >
                {children}
            </MuiSelect>
        </FormControl>
    );
};
