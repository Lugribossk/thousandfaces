import type {StyleDesc} from "@gpuix/react";
import type {ReactNode} from "react";

import {useTheme} from "./theme/ThemeProvider.tsx";

export type StackProps = {
    children: ReactNode;
    direction?: "column" | "row";
    spacing?: number;
    style?: StyleDesc;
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
