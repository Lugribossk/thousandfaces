import type {StyleDesc} from "@gpuix/react";
import type {ReactNode} from "react";

import {type TypographyVariant, useTheme} from "./theme.ts";

export type TypographyProps = {
    children: ReactNode;
    variant?: TypographyVariant;
    /** Overrides the variant's text color. */
    color?: string;
    /** Extra styles merged on top of the variant's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. */
    testId?: string;
};

export const Typography = ({children, variant = "body", color, style, testId}: TypographyProps) => {
    const theme = useTheme();
    const variantStyle = theme.typography[variant];

    // gpuix text does not inherit color and defaults to black, so always set an explicit color.
    const textColor = color ?? variantStyle.color ?? theme.colors.text;

    return (
        <text testId={testId} style={{...variantStyle, color: textColor, ...style}}>
            {children}
        </text>
    );
};
