import type {StyleDesc} from "@gpuix/react";
import {cloneElement, isValidElement, type ReactNode} from "react";

import {Typography} from "./Typography.tsx";
import type {IconProps} from "./icons/createIcon.tsx";
import {useTheme} from "./theme.ts";

export type TextFieldProps = {
    value: string;
    onChange: (value: string) => void;
    /** Caption shown above the field. */
    label?: string;
    placeholder?: string;
    /** Caption shown below the field, colored by error. */
    helperText?: string;
    /** Paints the field border and helperText in the error color. */
    error?: boolean;
    /** Icon shown inside the field before the text. */
    startIcon?: ReactNode;
    /** Icon shown inside the field after the text. */
    endIcon?: ReactNode;
    /** Renders a growing textarea instead of a single-line input. */
    multiline?: boolean;
    /** Rows the textarea starts at. Only applies with multiline. */
    minRows?: number;
    /** Rows the textarea grows to before scrolling. Only applies with multiline. */
    maxRows?: number;
    /** Called when Enter is pressed (Shift+Enter inserts a newline in multiline). */
    onSubmit?: () => void;
    /** Rejects edits and mutes the styling. */
    disabled?: boolean;
    /** Extra styles merged on top of the root's own. */
    style?: StyleDesc;
    /** Stable locator id for automation, on the editor element itself. */
    testId?: string;
};

export const TextField = ({
    value,
    onChange,
    label,
    placeholder,
    helperText,
    error = false,
    startIcon,
    endIcon,
    multiline = false,
    minRows = 3,
    maxRows,
    onSubmit,
    disabled = false,
    style,
    testId
}: TextFieldProps) => {
    const theme = useTheme();

    // Tint icons like placeholders unless they set their own color.
    const renderIcon = (icon: ReactNode) =>
        isValidElement<IconProps>(icon) && icon.props.color === undefined
            ? cloneElement(icon, {color: theme.colors.textMuted})
            : icon;

    const editorProps = {
        value,
        placeholder,
        readOnly: disabled,
        testId,
        onChange: (event: {value?: string}) => onChange(event.value ?? ""),
        onSubmit,
        theme: {caret: theme.colors.primary},
        style: {...theme.typography.body, color: theme.colors.text, flexGrow: 1}
    };

    return (
        <div style={{display: "flex", flexDirection: "column", gap: theme.spacing(0.5), ...style}}>
            {label !== undefined && <Typography variant="caption">{label}</Typography>}
            <div
                style={{
                    display: "flex",
                    flexDirection: "row",
                    // Top-align icons with the first row of a multiline field instead of floating mid-paragraph.
                    alignItems: multiline ? "flex-start" : "center",
                    gap: theme.spacing(1),
                    ...theme.padding(1),
                    backgroundColor: theme.colors.background,
                    borderWidth: 1,
                    borderColor: error ? theme.severity.error.main : theme.colors.border,
                    borderRadius: theme.radius,
                    ...(disabled ? {opacity: 0.5} : {})
                }}
            >
                {renderIcon(startIcon)}
                {multiline ? (
                    <textarea {...editorProps} minRows={minRows} maxRows={maxRows} />
                ) : (
                    <input {...editorProps} />
                )}
                {renderIcon(endIcon)}
            </div>
            {helperText !== undefined && (
                <Typography variant="caption" color={error ? theme.severity.error.main : undefined}>
                    {helperText}
                </Typography>
            )}
        </div>
    );
};
