import type {StyleDesc} from "@gpuix/react";

import {useTheme} from "./theme/ThemeProvider.tsx";

export type DividerProps = {
    orientation?: "horizontal" | "vertical";
    style?: StyleDesc;
    testId?: string;
};

/** A hairline separator. Stretches across the parent's cross axis. */
export const Divider = ({orientation = "horizontal", style, testId}: DividerProps) => {
    const theme = useTheme();

    return (
        <div
            testId={testId}
            style={{
                ...(orientation === "horizontal" ? {height: 1} : {width: 1}),
                flexShrink: 0,
                backgroundColor: theme.palette.divider,
                ...style
            }}
        />
    );
};
