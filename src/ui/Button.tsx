import type {StyleDesc} from "@gpuix/react";
import {cloneElement, isValidElement, type ReactNode} from "react";
import {useLocation} from "wouter";

import {LoadingIndicator} from "./LoadingIndicator.tsx";
import type {HostProps} from "./gpuix.ts";
import type {IconProps} from "./icons/createIcon.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";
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

export type ButtonProps = HostProps & {
    children: ReactNode;
    onClick?: () => void;
    href?: string;
    variant?: ButtonVariant;
    color?: ButtonColor;
    startIcon?: ReactNode;
    endIcon?: ReactNode;
    disabled?: boolean;
    loading?: boolean;
    style?: Sx;
    testId?: string;
};

export const Button = (props: ButtonProps) =>
    props.href === undefined ? <PlainButton {...props} /> : <LinkButton {...props} href={props.href} />;

/** Button with an href. Split out since the router hook needs a Router, which a plain button should not require. */
const LinkButton = ({href, onClick, ...props}: ButtonProps & {href: string}) => {
    const [, navigate] = useLocation();

    return (
        <Button
            {...props}
            onClick={() => {
                onClick?.();
                navigate(href);
            }}
        />
    );
};

const PlainButton = ({
    children,
    onClick,
    variant = "contained",
    color = "primary",
    startIcon,
    endIcon,
    disabled = false,
    loading = false,
    style,
    testId,
    href: _href,
    ...hostProps
}: ButtonProps) => {
    const theme = useTheme();
    const variantStyle = variantStyles(theme, theme.palette[color])[variant];

    // Tint icons to match the label unless they set their own color.
    const renderIcon = (icon: ReactNode) =>
        isValidElement<IconProps>(icon) && icon.props.color === undefined
            ? cloneElement(icon, {color: variantStyle.contentColor, size: 18})
            : icon;

    let stateStyle: Sx = {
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
            {...hostProps}
            onClick={disabled || loading ? undefined : onClick}
            testId={testId}
            style={resolveSx(theme, {
                display: "flex",
                alignSelf: "flex-start",
                alignItems: "center",
                justifyContent: "center",
                py: 1,
                px: 2,
                gap: 1,
                borderRadius: theme.shape.borderRadius,
                userSelect: "none",
                ...variantStyle.root,
                ...stateStyle,
                ...style
            })}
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
