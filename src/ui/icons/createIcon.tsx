import {styled, SvgIcon, type SvgIconProps} from "@mui/material";
import {type FunctionComponent, memo, type ReactNode} from "react";

// Lucide icons are strokes, where Mui's icons are fills.
const LucideSvg = styled(SvgIcon)({
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round",
    strokeLinejoin: "round"
});

/**
 * Creates an icon component from the content of a 24x24 Lucide svg. Used by the generated Icons.tsx. Takes Mui's icon
 * props, so `fontSize="small"` or `fontSize="inherit"` size it and it inherits the surrounding text color.
 */
export const createIcon = (name: string, content: ReactNode): FunctionComponent<SvgIconProps> => {
    const Icon: FunctionComponent<SvgIconProps> & {muiName: string} = ({ref, ...props}) => (
        <LucideSvg ref={ref} data-testid={`${name}Icon`} strokeWidth={1.5} {...props}>
            {content}
        </LucideSvg>
    );
    Icon.displayName = `${name}Icon`;
    // Marks it as an icon for the Mui components that size and space their icon children.
    Icon.muiName = SvgIcon.muiName;

    return memo(Icon);
};
