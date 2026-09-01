import type {StyleDesc} from "@gpuix/react";
import {cloneElement, isValidElement, type ReactNode} from "react";

import {LoadingIndicator} from "./LoadingIndicator.tsx";
import type {IconProps} from "./icons/createIcon.tsx";
import {type Theme, useTheme} from "./theme.ts";

export type ButtonVariant = "contained" | "outlined" | "text";

const variantStyles = (
    theme: Theme
): Record<ButtonVariant, {root: StyleDesc; hover: StyleDesc; active: StyleDesc; contentColor: string}> => ({
    contained: {
        root: {backgroundColor: theme.colors.primary},
        hover: {backgroundColor: theme.colors.primaryHover},
        active: {backgroundColor: theme.colors.primaryActive},
        contentColor: theme.colors.primaryContrast
    },
    outlined: {
        root: {borderWidth: 1, borderColor: theme.colors.primary},
        hover: {backgroundColor: theme.colors.surfaceHover},
        active: {backgroundColor: theme.colors.surfaceActive},
        contentColor: theme.colors.primary
    },
    text: {
        root: {},
        hover: {backgroundColor: theme.colors.surfaceHover},
        active: {backgroundColor: theme.colors.surfaceActive},
        contentColor: theme.colors.primary
    }
});

export type ButtonProps = {
    children: ReactNode;
    onClick?: () => void;
    variant?: ButtonVariant;
    /** Icon shown before the label. */
    startIcon?: ReactNode;
    /** Icon shown after the label. */
    endIcon?: ReactNode;
    /** Ignores clicks and mutes the styling. */
    disabled?: boolean;
    /** Shows a loading indicator instead of the children, and ignores clicks. */
    loading?: boolean;
    /** Extra styles merged on top of the button's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. */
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
            ? cloneElement(icon, {color: variantStyle.contentColor})
            : icon;

    let stateStyle: StyleDesc = {
        cursor: "pointer",
        hover: variantStyle.hover,
        active: variantStyle.active
    };
    if (disabled) {
        stateStyle = {opacity: 0.5, cursor: "not-allowed"};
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
                borderRadius: theme.radius,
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
                    style={{flexGrow: 0, height: theme.typography.body.lineHeight}}
                />
            ) : (
                <>
                    {renderIcon(startIcon)}
                    <text style={{...theme.typography.body, fontWeight: 500, color: variantStyle.contentColor}}>
                        {children}
                    </text>
                    {renderIcon(endIcon)}
                </>
            )}
        </div>
    );
};
