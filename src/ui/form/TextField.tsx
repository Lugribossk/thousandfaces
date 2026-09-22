import {TextField as MuiTextField, type TextFieldProps as MuiTextFieldProps} from "@mui/material";
import React, {type KeyboardEvent} from "react";

type TextFieldProps = Omit<MuiTextFieldProps, "value" | "onChange"> & {
    value: string;
    onChange: (value: string) => void;
    /** Called when Enter is pressed (Shift+Enter inserts a newline in multiline). */
    onSubmit?: () => void;
    /** Goes on the input element itself, which is what tests type into. */
    testId?: string;
};

/** Mui's TextField with the value itself in onChange and Enter as a submit, which is what useForm's fields expect. */
export const TextField: React.FunctionComponent<TextFieldProps> = ({
    value,
    onChange,
    onSubmit,
    testId,
    onKeyDown,
    slotProps,
    ...props
}) => {
    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        onKeyDown?.(event);
        // Enter also commits an IME candidate, which must not send the text before the characters land in it.
        if (onSubmit && event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onSubmit();
        }
    };

    // Merged with what the caller puts on the input, like an aria-label, when that is given as an object.
    const htmlInput = typeof slotProps?.htmlInput === "object" ? slotProps.htmlInput : {};

    return (
        <MuiTextField
            {...props}
            value={value}
            onChange={event => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            slotProps={{...slotProps, htmlInput: testId ? {...htmlInput, "data-testid": testId} : slotProps?.htmlInput}}
        />
    );
};
