import {type FunctionComponent, memo} from "react";

import {useTheme} from "../theme/ThemeProvider.tsx";
import {type Color, resolveSx, type Sx} from "../theme/sx.ts";

export type IconProps = {
    size?: number;
    color?: Color;
    style?: Sx;
    testId?: string;
};

/** Creates an icon component from raw svg markup. Used by the generated Icons.tsx. */
export const createIcon = (name: string, source: string): FunctionComponent<IconProps> => {
    const Icon = ({size = 24, color, style, testId}: IconProps) => {
        const theme = useTheme();

        // gpuix draws svgs as one monochrome shape tinted by color; without a color it does not paint at all.
        return (
            <svg
                source={source}
                testId={testId ?? `${name}Icon`}
                style={resolveSx(theme, {width: size, height: size, color: color ?? "text.primary", ...style})}
            />
        );
    };
    Icon.displayName = `${name}Icon`;

    return memo(Icon);
};
