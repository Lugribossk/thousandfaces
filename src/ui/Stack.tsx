import type {ReactNode} from "react";

import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";

export type StackProps = {
    children: ReactNode;
    direction?: "column" | "row";
    /** Gap between the children in spacing units. */
    spacing?: number;
    style?: Sx;
    testId?: string;
};

export const Stack = ({children, direction = "column", spacing = 0, style, testId}: StackProps) => {
    const theme = useTheme();

    return (
        <div
            testId={testId}
            style={resolveSx(theme, {display: "flex", flexDirection: direction, gap: spacing, ...style})}
        >
            {children}
        </div>
    );
};
