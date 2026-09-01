import {motion, type StyleDesc} from "@gpuix/react";
import {useEffect, useState} from "react";

import {useTheme} from "./theme.ts";

const dots = [0, 1, 2];
const pulseSeconds = 0.35;
const staggerSeconds = 0.15;
const cycleMs = (pulseSeconds + staggerSeconds * (dots.length - 1)) * 1000;

export type LoadingIndicatorProps = {
    /** Diameter of each dot in pixels. */
    size?: number;
    /** Overrides the theme primary color. */
    color?: string;
    /** Extra styles merged on top of the indicator's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. */
    testId?: string;
};

/**
 * Indeterminate loading indicator: three dots pulsing in a wave.
 * Fills and centers itself in the parent by default.
 */
export const LoadingIndicator = ({size = 10, color, style, testId}: LoadingIndicatorProps) => {
    const theme = useTheme();
    // gpuix motion has no looping, so ping-pong the target from a timer.
    // Each flip is one React render; the frames in between are native.
    const [up, setUp] = useState(true);

    useEffect(() => {
        const interval = setInterval(() => setUp(v => !v), cycleMs);
        return () => clearInterval(interval);
    }, []);

    return (
        <div
            testId={testId}
            style={{
                display: "flex",
                flexGrow: 1,
                alignItems: "center",
                justifyContent: "center",
                gap: theme.spacing(1),
                ...style
            }}
        >
            {dots.map(dot => (
                <motion.div
                    key={dot}
                    initial={{opacity: 0.25}}
                    animate={{opacity: up ? 1 : 0.25}}
                    transition={{duration: pulseSeconds, delay: dot * staggerSeconds, ease: "easeInOut"}}
                    style={{
                        width: size,
                        height: size,
                        borderRadius: 999,
                        backgroundColor: color ?? theme.colors.primary
                    }}
                />
            ))}
        </div>
    );
};
