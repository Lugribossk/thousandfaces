import type {StyleDesc} from "@gpuix/react";
import {cloneElement, isValidElement, type ReactNode} from "react";

import {LoadingIndicator} from "./LoadingIndicator.tsx";
import type {IconProps} from "./icons/createIcon.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";
import type {Theme} from "./theme/theme.ts";

export type ButtonVariant = "contained" | "outlined" | "text";

const variantStyles = (
    theme: Theme
): Record<ButtonVariant, {root: StyleDesc; hover: StyleDesc; active: StyleDesc; contentColor: string}> => ({
    contained: {
        root: {backgroundColor: theme.palette.primary.main},
        hover: {backgroundColor: theme.palette.primary.dark},
        active: {backgroundColor: theme.palette.primary.dark},
        contentColor: theme.palette.primary.contrastText
    },
    outlined: {
        // Padding shrinks by the border width so it is the same height as the other variants.
        root: {
            borderWidth: 1,
            borderColor: theme.palette.primary.main,
            paddingTop: theme.spacing(1) - 1,
            paddingRight: theme.spacing(2) - 1,
            paddingBottom: theme.spacing(1) - 1,
            paddingLeft: theme.spacing(2) - 1
        },
        hover: {backgroundColor: theme.palette.action.hover},
        active: {backgroundColor: theme.palette.action.focus},
        contentColor: theme.palette.primary.main
    },
    text: {
        root: {},
        hover: {backgroundColor: theme.palette.action.hover},
        active: {backgroundColor: theme.palette.action.focus},
        contentColor: theme.palette.primary.main
    }
});

export type ButtonProps = {
    children: ReactNode;
    onClick?: () => void;
    variant?: ButtonVariant;
    startIcon?: ReactNode;
    endIcon?: ReactNode;
    disabled?: boolean;
    loading?: boolean;
    style?: StyleDesc;
    testId?: string;
};

export const Button = ({
    children,
    onClick,
    variant = "contained",
    startIcon,
    endIcon,
    disabled = false,
    loading = false,
    style,
    testId
}: ButtonProps) => {
    const theme = useTheme();
    const variantStyle = variantStyles(theme)[variant];

    // Tint icons to match the label unless they set their own color.
    const renderIcon = (icon: ReactNode) =>
        isValidElement<IconProps>(icon) && icon.props.color === undefined
            ? cloneElement(icon, {color: variantStyle.contentColor, size: 18})
            : icon;

    let stateStyle: StyleDesc = {
        cursor: "pointer",
        hover: variantStyle.hover,
        active: variantStyle.active
    };
    if (disabled) {
        stateStyle = {opacity: theme.palette.action.disabledOpacity, cursor: "default"};
    } else if (loading) {
        stateStyle = {cursor: "default"};
    }

    return (
        <div
            onClick={disabled || loading ? undefined : onClick}
            testId={testId}
            style={{
                display: "flex",
                alignSelf: "flex-start",
                alignItems: "center",
                justifyContent: "center",
                ...theme.padding(1, 2),
                gap: theme.spacing(1),
                borderRadius: theme.shape.borderRadius,
                userSelect: "none",
                ...variantStyle.root,
                ...stateStyle,
                ...style
            }}
        >
            {loading ? (
                // Match the label's line height so the button does not change size.
                <LoadingIndicator
                    size={8}
                    color={variantStyle.contentColor}
                    style={{flexGrow: 0, height: theme.typography.button.lineHeight}}
                />
            ) : (
                <>
                    {renderIcon(startIcon)}
                    <text
                        style={{
                            fontFamily: theme.typography.fontFamily,
                            ...theme.typography.button,
                            color: variantStyle.contentColor
                        }}
                    >
                        {children}
                    </text>
                    {renderIcon(endIcon)}
                </>
            )}
        </div>
    );
};
