import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";

export type DividerProps = {
    orientation?: "horizontal" | "vertical";
    style?: Sx;
    testId?: string;
};

/** A separator. Stretches across the parent's cross axis. */
export const Divider = ({orientation = "horizontal", style, testId}: DividerProps) => {
    const theme = useTheme();

    return (
        <div
            testId={testId}
            style={resolveSx(theme, {
                ...(orientation === "horizontal" ? {height: 1} : {width: 1}),
                flexShrink: 0,
                bgcolor: "divider",
                ...style
            })}
        />
    );
};
