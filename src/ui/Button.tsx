import type {StyleDesc} from "@gpuix/react";
import {cloneElement, isValidElement, type ReactNode} from "react";

import {ButtonBase, type ButtonBaseProps} from "./ButtonBase.tsx";
import {LoadingIndicator} from "./LoadingIndicator.tsx";
import type {IconProps} from "./icons/createIcon.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";
import {darken, type PaletteColor, type Severity, type Theme} from "./theme/theme.ts";

export type ButtonVariant = "contained" | "outlined" | "text";

export type ButtonColor = "primary" | Severity;

const variantStyles = (
    theme: Theme,
    color: PaletteColor
): Record<ButtonVariant, {root: StyleDesc; hover: StyleDesc; active: StyleDesc; contentColor: string}> => ({
    contained: {
        root: {backgroundColor: color.main},
        hover: {backgroundColor: color.dark},
        active: {backgroundColor: darken(color.dark, 0.2)},
        contentColor: color.contrastText
    },
    outlined: {
        // Padding shrinks by the border width so it is the same height as the other variants.
        root: {
            borderWidth: 1,
            borderColor: color.main,
            paddingTop: theme.spacing(1) - 1,
            paddingRight: theme.spacing(2) - 1,
            paddingBottom: theme.spacing(1) - 1,
            paddingLeft: theme.spacing(2) - 1
        },
        hover: {backgroundColor: theme.palette.action.hover},
        active: {backgroundColor: theme.palette.action.focus},
        contentColor: color.main
    },
    text: {
        root: {},
        hover: {backgroundColor: theme.palette.action.hover},
        active: {backgroundColor: theme.palette.action.focus},
        contentColor: color.main
    }
});

export type ButtonProps = Omit<ButtonBaseProps, "hover" | "active"> & {
    variant?: ButtonVariant;
    color?: ButtonColor;
    startIcon?: ReactNode;
    endIcon?: ReactNode;
};

export const Button = ({
    children,
    variant = "contained",
    color = "primary",
    startIcon,
    endIcon,
    loading = false,
    style,
    ...baseProps
}: ButtonProps) => {
    const theme = useTheme();
    const variantStyle = variantStyles(theme, theme.palette[color])[variant];

    // Tint icons to match the label unless they set their own color.
    const renderIcon = (icon: ReactNode) =>
        isValidElement<IconProps>(icon) && icon.props.color === undefined
            ? cloneElement(icon, {color: variantStyle.contentColor, size: 18})
            : icon;

    return (
        <ButtonBase
            {...baseProps}
            loading={loading}
            hover={variantStyle.hover}
            active={variantStyle.active}
            style={{
                alignSelf: "flex-start",
                justifyContent: "center",
                py: 1,
                px: 2,
                gap: 1,
                borderRadius: theme.shape.borderRadius,
                ...variantStyle.root,
                ...style
            }}
        >
            {loading && (
                // Match the label's line height so the button does not change size.
                <LoadingIndicator
                    size={8}
                    color={variantStyle.contentColor}
                    style={{flexGrow: 0, height: theme.typography.button.lineHeight}}
                />
            )}
            {!loading && (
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
        </ButtonBase>
    );
};
