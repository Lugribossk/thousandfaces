import type {StyleDesc} from "@gpuix/react";
import {cloneElement, isValidElement, type ReactNode, useState} from "react";

import {Typography} from "./Typography.tsx";
import type {IconProps} from "./icons/createIcon.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";
import {type Theme, toNativeTheme} from "./theme/theme.ts";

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
    autoFocus?: boolean;
    fullWidth?: boolean;
    style?: StyleDesc;
    testId?: string;
};

const borderColor = (theme: Theme, {error, focused}: {error: boolean; focused: boolean}) => {
    if (error) {
        return theme.palette.error.main;
    }
    return focused ? theme.palette.primary.main : theme.palette.divider;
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
    autoFocus = false,
    fullWidth = false,
    style,
    testId
}: TextFieldProps) => {
    const theme = useTheme();
    const [focused, setFocused] = useState(false);

    // Tint icons like placeholders unless they set their own color, and size them like Button's.
    const renderIcon = (icon: ReactNode) =>
        isValidElement<IconProps>(icon) && icon.props.color === undefined
            ? cloneElement(icon, {color: theme.palette.text.secondary, size: 18})
            : icon;

    const editorProps = {
        value,
        placeholder,
        readOnly: disabled,
        autoFocus,
        testId,
        onChange: (event: {value?: string}) => onChange(event.value ?? ""),
        onSubmit,
        onFocus: () => setFocused(true),
        onBlur: () => setFocused(false),
        theme: toNativeTheme(theme),
        style: {
            fontFamily: theme.typography.fontFamily,
            ...theme.typography.body,
            color: theme.palette.text.primary,
            flexGrow: 1
        }
    };

    return (
        <div
            style={{
                display: "flex",
                flexDirection: "column",
                gap: theme.spacing(0.5),
                ...(fullWidth ? {width: "100%"} : {}),
                ...style
            }}
        >
            {label !== undefined && <Typography variant="caption">{label}</Typography>}
            <div
                style={{
                    display: "flex",
                    flexDirection: "row",
                    // Top-align icons with the first row of a multiline field instead of floating mid-paragraph.
                    alignItems: multiline ? "flex-start" : "center",
                    gap: theme.spacing(1),
                    // Wider at the sides, like Mui, so an icon sits as far from the side border as from the top and bottom.
                    ...theme.padding(1, 1.5),
                    backgroundColor: theme.palette.background.default,
                    borderWidth: 1,
                    borderColor: borderColor(theme, {error, focused}),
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
