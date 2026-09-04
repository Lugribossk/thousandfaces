import {cloneElement, isValidElement, type ReactNode, useState} from "react";

import {Typography} from "../Typography.tsx";
import type {IconProps} from "../icons/createIcon.tsx";
import {useTheme} from "../theme/ThemeProvider.tsx";
import {type Color, resolveSx, type Sx} from "../theme/sx.ts";
import {toNativeTheme} from "../theme/theme.ts";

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
    /** Rows before the field scrolls internally. Unbounded when left out. */
    maxRows?: number;
    /** Called when Enter is pressed (Shift+Enter inserts a newline in multiline). */
    onSubmit?: () => void;
    disabled?: boolean;
    autoFocus?: boolean;
    fullWidth?: boolean;
    style?: Sx;
    testId?: string;
};

const borderColor = ({error, focused}: {error: boolean; focused: boolean}): Color => {
    if (error) {
        return "error.main";
    }
    return focused ? "primary.main" : "divider";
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
    // gpuix caps a textarea at 10 rows unless told otherwise, so a big cap stands in for none.
    maxRows = 10_000,
    onSubmit,
    disabled = false,
    autoFocus = false,
    fullWidth = false,
    style,
    testId
}: TextFieldProps) => {
    const theme = useTheme();
    // gpuix fires no focus event for autoFocus, so start out focused in that case.
    const [focused, setFocused] = useState(autoFocus);

    // Tint icons like placeholders unless they set their own color, and size them like Button's.
    const renderIcon = (icon: ReactNode) =>
        isValidElement<IconProps>(icon) && !icon.props.color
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
            style={resolveSx(theme, {
                display: "flex",
                flexDirection: "column",
                gap: 0.5,
                ...(fullWidth ? {width: "100%"} : {}),
                ...style
            })}
        >
            {label && <Typography variant="caption">{label}</Typography>}
            <div
                style={resolveSx(theme, {
                    display: "flex",
                    flexDirection: "row",
                    // Top-align icons with the first row of a multiline field instead of floating mid-paragraph.
                    alignItems: multiline ? "flex-start" : "center",
                    gap: 1,
                    // Wider at the sides, like Mui, so an icon sits as far from the side border as from the top and bottom.
                    py: 1,
                    px: 1.5,
                    // The app root turns selection off; what is typed must stay selectable.
                    userSelect: "text",
                    bgcolor: "background.default",
                    borderWidth: 1,
                    borderColor: borderColor({error, focused}),
                    borderRadius: theme.shape.borderRadius,
                    ...(disabled ? {opacity: theme.palette.action.disabledOpacity} : {})
                })}
            >
                {renderIcon(startIcon)}
                {multiline ? (
                    <textarea {...editorProps} minRows={minRows} maxRows={maxRows} />
                ) : (
                    <input {...editorProps} />
                )}
                {renderIcon(endIcon)}
            </div>
            {helperText && (
                <Typography variant="caption" color={error ? "error.main" : undefined}>
                    {helperText}
                </Typography>
            )}
        </div>
    );
};
