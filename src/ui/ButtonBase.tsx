import type {ReactNode} from "react";
import {useLocation} from "wouter";

import type {HostProps} from "./gpuix.ts";
import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";

export type ButtonBaseProps = HostProps & {
    children: ReactNode;
    onClick?: () => void;
    href?: string;
    disabled?: boolean;
    loading?: boolean;
    hover?: Sx;
    active?: Sx;
    style?: Sx;
    testId?: string;
};

/**
 * The clickable root shared by Button, IconButton and ListItemButton: click handling, disabled and loading states, hover and
 * pressed styles, and href navigation. Spreads HostProps onto its div so it works as an asChild trigger.
 */
export const ButtonBase = (props: ButtonBaseProps) => {
    if (props.href === undefined) {
        return <PlainButtonBase {...props} />;
    }
    return <LinkButtonBase {...props} href={props.href} />;
};

/** Split out since the router hook needs a Router, which a plain button should not require. */
const LinkButtonBase = ({href, onClick, ...props}: ButtonBaseProps & {href: string}) => {
    const [, navigate] = useLocation();

    return (
        <PlainButtonBase
            {...props}
            onClick={() => {
                onClick?.();
                navigate(href);
            }}
        />
    );
};

const PlainButtonBase = ({
    children,
    onClick,
    href: _href,
    disabled = false,
    loading = false,
    hover,
    active,
    style,
    testId,
    ...hostProps
}: ButtonBaseProps) => {
    const theme = useTheme();

    let stateStyle: Sx = {cursor: "pointer", hover, active};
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
                flexDirection: "row",
                alignItems: "center",
                userSelect: "none",
                ...stateStyle,
                ...style
            })}
        >
            {children}
        </div>
    );
};
