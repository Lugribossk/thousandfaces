import type {StyleDesc} from "@gpuix/react";
import type {ReactNode} from "react";

import {useTheme} from "./theme.ts";

export type PaperProps = {
    children: ReactNode;
    /** Fires on clicks outside the paper, for click-outside-to-close overlays. */
    onMouseDownOutside?: () => void;
    /** Extra styles merged on top of the paper's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. */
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
                backgroundColor: theme.colors.surface,
                borderWidth: 1,
                borderColor: theme.colors.border,
                borderRadius: theme.radius,
                // Clip children to the rounded corners.
                overflow: "hidden",
                ...style
            }}
        >
            {children}
        </div>
    );
};
