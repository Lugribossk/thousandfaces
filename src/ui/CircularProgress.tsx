import {useTheme} from "./theme/ThemeProvider.tsx";
import {type Color, resolveSx, type Sx} from "./theme/sx.ts";

export type CircularProgressProps = {
    /** How much of the ring is filled, from 0 to 1. */
    value: number;
    /** Diameter in pixels. */
    size?: number;
    /** Stroke width in pixels. */
    thickness?: number;
    color?: Color;
    style?: Sx;
    testId?: string;
};

/** The svg arc from the top of the ring clockwise around the given share of it, in a viewBox the size of the ring. */
const ringSvg = (fraction: number, size: number, thickness: number): string => {
    const center = size / 2;
    const radius = center - thickness / 2;
    const attributes = `fill="none" stroke="currentColor" stroke-width="${thickness}" stroke-linecap="round"`;
    let shape: string;
    if (fraction >= 1) {
        shape = `<circle cx="${center}" cy="${center}" r="${radius}" ${attributes}/>`;
    } else {
        const angle = fraction * 2 * Math.PI - Math.PI / 2;
        const x = center + radius * Math.cos(angle);
        const y = center + radius * Math.sin(angle);
        const largeArc = fraction > 0.5 ? 1 : 0;
        shape = `<path d="M ${center} ${center - radius} A ${radius} ${radius} 0 ${largeArc} 1 ${x} ${y}" ${attributes}/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${shape}</svg>`;
};

/**
 * A determinate ring like Mui's CircularProgress, drawn as a faint full track with the filled arc on top. gpuix paints
 * each svg as one tinted shape, so the two colors take two stacked svgs.
 */
export const CircularProgress = ({
    value,
    size = 24,
    thickness = 3,
    color = "primary.main",
    style,
    testId
}: CircularProgressProps) => {
    const theme = useTheme();
    const fraction = Math.min(1, Math.max(0, value));
    const layer: Sx = {position: "absolute", top: 0, left: 0, width: size, height: size};

    return (
        <div testId={testId} style={resolveSx(theme, {position: "relative", width: size, height: size, ...style})}>
            <svg source={ringSvg(1, size, thickness)} style={resolveSx(theme, {...layer, color: "divider"})} />
            {fraction > 0 && (
                <svg source={ringSvg(fraction, size, thickness)} style={resolveSx(theme, {...layer, color})} />
            )}
        </div>
    );
};
