import type {StyleDesc} from "@gpuix/react";
import type {ReactNode} from "react";

import {useTheme} from "./theme.ts";

export type StackProps = {
    children: ReactNode;
    /** Layout direction, vertical by default like Mui. */
    direction?: "column" | "row";
    /** Gap between children in theme spacing units. */
    spacing?: number;
    /** Extra styles merged on top of the stack's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. */
    testId?: string;
};

export const Stack = ({children, direction = "column", spacing = 0, style, testId}: StackProps) => {
    const theme = useTheme();

    return (
        <div testId={testId} style={{display: "flex", flexDirection: direction, gap: theme.spacing(spacing), ...style}}>
            {children}
        </div>
    );
};
