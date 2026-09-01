import type {StyleDesc} from "@gpuix/react";
import {type FunctionComponent, memo} from "react";

import {useTheme} from "../theme.ts";

export type IconProps = {
    /** Width and height in pixels. */
    size?: number;
    /** Overrides the theme text color. */
    color?: string;
    /** Extra styles merged on top of the icon's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. Defaults to the icon's name, e.g. "SearchIcon". */
    testId?: string;
};

/** Creates an icon component from raw svg markup. Used by the generated Icons.tsx. */
export const createIcon = (name: string, source: string): FunctionComponent<IconProps> => {
    const Icon = ({size = 16, color, style, testId}: IconProps) => {
        const theme = useTheme();

        // gpuix draws svgs as one monochrome shape tinted by color; without a color it does not paint at all.
        return (
            <svg
                source={source}
                testId={testId ?? `${name}Icon`}
                style={{width: size, height: size, color: color ?? theme.colors.text, ...style}}
            />
        );
    };
    Icon.displayName = `${name}Icon`;

    return memo(Icon);
};
