import type {StyleDesc} from "@gpuix/react";
import type {ReactNode} from "react";

import {useTheme} from "./theme/ThemeProvider.tsx";

export type PaperProps = {
    children: ReactNode;
    /** Fires on clicks outside the paper, for click-outside-to-close overlays. */
    onMouseDownOutside?: () => void;
    style?: StyleDesc;
    testId?: string;
};

/** The raised bordered surface underneath Card, Dialog and Alert. */
export const Paper = ({children, onMouseDownOutside, style, testId}: PaperProps) => {
    const theme = useTheme();

    return (
        <div
            testId={testId}
            onMouseDownOutside={onMouseDownOutside}
            style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor: theme.palette.background.paper,
                borderWidth: 1,
                borderColor: theme.palette.divider,
                borderRadius: theme.shape.borderRadius,
                // Clip children to the rounded corners.
                overflow: "hidden",
                ...style
            }}
        >
            {children}
        </div>
    );
};
