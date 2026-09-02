import type {ReactNode} from "react";

import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";

export type PaperProps = {
    children: ReactNode;
    /** Fires on clicks outside the paper, for click-outside-to-close overlays. */
    onMouseDownOutside?: () => void;
    style?: Sx;
    testId?: string;
};

/** The raised bordered surface underneath Card, Dialog and Alert. */
export const Paper = ({children, onMouseDownOutside, style, testId}: PaperProps) => {
    const theme = useTheme();

    return (
        <div
            testId={testId}
            onMouseDownOutside={onMouseDownOutside}
            style={resolveSx(theme, {
                display: "flex",
                flexDirection: "column",
                bgcolor: "background.paper",
                borderWidth: 1,
                borderColor: "divider",
                borderRadius: theme.shape.borderRadius,
                // Clip children to the rounded corners.
                overflow: "hidden",
                ...style
            })}
        >
            {children}
        </div>
    );
};
