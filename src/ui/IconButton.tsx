import type {ReactNode} from "react";

import {LoadingIndicator} from "./LoadingIndicator.tsx";
import type {HostProps} from "./gpuix.ts";
import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";

export type IconButtonProps = HostProps & {
    /** The icon to show, from Icons.tsx. */
    children: ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    loading?: boolean;
    style?: Sx;
    testId?: string;
};

// The default size of the icons in Icons.tsx, so the button keeps its size while loading.
const iconSize = 24;

export const IconButton = ({
    children,
    onClick,
    disabled = false,
    loading = false,
    style,
    testId,
    ...hostProps
}: IconButtonProps) => {
    const theme = useTheme();

    let stateStyle: Sx = {
        cursor: "pointer",
        hover: {bgcolor: "action.hover"},
        active: {bgcolor: "action.focus"}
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
                p: 1,
                borderRadius: 999,
                userSelect: "none",
                ...stateStyle,
                ...style
            })}
        >
            {loading ? (
                <LoadingIndicator
                    size={4}
                    color={theme.palette.text.primary}
                    style={{flexGrow: 0, gap: 2, width: iconSize, height: iconSize}}
                />
            ) : (
                children
            )}
        </div>
    );
};
