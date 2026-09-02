import type {ReactNode} from "react";

import type {HostProps} from "./gpuix.ts";
import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";

export type BoxProps = HostProps & {
    children?: ReactNode;
    onClick?: () => void;
    style?: Sx;
    testId?: string;
};

/** A plain div whose style takes the Sx shorthands, for layout in app code. Flex column by default like Stack. */
export const Box = ({children, onClick, style, testId, ...hostProps}: BoxProps) => {
    const theme = useTheme();

    return (
        <div
            {...hostProps}
            onClick={onClick}
            testId={testId}
            style={resolveSx(theme, {display: "flex", flexDirection: "column", ...style})}
        >
            {children}
        </div>
    );
};
