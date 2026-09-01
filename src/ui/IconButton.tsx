import type {StyleDesc} from "@gpuix/react";
import type {ReactNode} from "react";

import {LoadingIndicator} from "./LoadingIndicator.tsx";
import {useTheme} from "./theme.ts";

export type IconButtonProps = {
    /** The icon to show, from Icons.tsx. */
    children: ReactNode;
    onClick?: () => void;
    /** Ignores clicks and mutes the styling. */
    disabled?: boolean;
    /** Shows a loading indicator instead of the icon, and ignores clicks. */
    loading?: boolean;
    /** Extra styles merged on top of the button's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. */
    testId?: string;
};

// The default size of the icons in Icons.tsx, so the button keeps its size while loading.
const iconSize = 16;

export const IconButton = ({children, onClick, disabled = false, loading = false, style, testId}: IconButtonProps) => {
    const theme = useTheme();

    let stateStyle: StyleDesc = {
        cursor: "pointer",
        hover: {backgroundColor: theme.colors.surfaceHover},
        active: {backgroundColor: theme.colors.surfaceActive}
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
                ...theme.padding(1),
                // Circular like Mui.
                borderRadius: 999,
                userSelect: "none",
                ...stateStyle,
                ...style
            }}
        >
            {loading ? (
                <LoadingIndicator
                    size={4}
                    color={theme.colors.text}
                    style={{flexGrow: 0, gap: 2, width: iconSize, height: iconSize}}
                />
            ) : (
                children
            )}
        </div>
    );
};
