import type {StyleDesc} from "@gpuix/react";
import {cloneElement, isValidElement, type ReactNode} from "react";

import {Typography} from "./Typography.tsx";
import type {IconProps} from "./icons/createIcon.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";

export type TextFieldProps = {
    value: string;
    onChange: (value: string) => void;
    label?: string;
    placeholder?: string;
    helperText?: string;
    error?: boolean;
    startIcon?: ReactNode;
    endIcon?: ReactNode;
    multiline?: boolean;
    minRows?: number;
    maxRows?: number;
    /** Called when Enter is pressed (Shift+Enter inserts a newline in multiline). */
    onSubmit?: () => void;
    disabled?: boolean;
    style?: StyleDesc;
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
            ? cloneElement(icon, {color: theme.palette.text.secondary})
            : icon;

    const editorProps = {
        value,
        placeholder,
        readOnly: disabled,
        testId,
        onChange: (event: {value?: string}) => onChange(event.value ?? ""),
        onSubmit,
        theme: {appearance: theme.palette.mode, caret: theme.palette.primary.main},
        style: {
            fontFamily: theme.typography.fontFamily,
            ...theme.typography.body,
            color: theme.palette.text.primary,
            flexGrow: 1
        }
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
                    backgroundColor: theme.palette.background.default,
                    borderWidth: 1,
                    borderColor: error ? theme.palette.error.main : theme.palette.divider,
                    borderRadius: theme.shape.borderRadius,
                    ...(disabled ? {opacity: theme.palette.action.disabledOpacity} : {})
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
                <Typography variant="caption" color={error ? theme.palette.error.main : undefined}>
                    {helperText}
                </Typography>
            )}
        </div>
    );
};
