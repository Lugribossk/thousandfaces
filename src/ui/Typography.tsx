import type {ReactNode} from "react";

import {useTheme} from "./theme/ThemeProvider.tsx";
import {type Color, resolveSx, type Sx} from "./theme/sx.ts";
import type {TypographyVariant} from "./theme/theme.ts";

export type TypographyProps = {
    children: ReactNode;
    variant?: TypographyVariant;
    color?: Color;
    style?: Sx;
    testId?: string;
};

export const Typography = ({children, variant = "body", color, style, testId}: TypographyProps) => {
    const theme = useTheme();
    const variantStyle = theme.typography[variant];

    // gpuix text does not inherit color and defaults to black, so always set an explicit color.
    const textColor = color ?? variantStyle.color ?? theme.palette.text.primary;

    return (
        <text
            testId={testId}
            style={resolveSx(theme, {
                fontFamily: theme.typography.fontFamily,
                ...variantStyle,
                color: textColor,
                ...style
            })}
        >
            {children}
        </text>
    );
};
