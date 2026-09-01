import type {StyleDesc} from "@gpuix/react";
import type {ReactNode} from "react";

import {Typography} from "./Typography.tsx";
import {CheckIcon} from "./icons/Icons.tsx";
import {useTheme} from "./theme.ts";

export type CheckboxProps = {
    value: boolean;
    onChange: (value: boolean) => void;
    /** A string renders as body Typography; pass a node to take over. The whole row toggles. */
    label?: ReactNode;
    /** Ignores clicks and mutes the styling. */
    disabled?: boolean;
    /** Extra styles merged on top of the checkbox's own. */
    style?: StyleDesc;
    /** Stable locator id for automation. */
    testId?: string;
};

const boxSize = 16;

export const Checkbox = ({value, onChange, label, disabled = false, style, testId}: CheckboxProps) => {
    const theme = useTheme();

    return (
        <div
            onClick={disabled ? undefined : () => onChange(!value)}
            testId={testId}
            style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                alignSelf: "flex-start",
                gap: theme.spacing(1),
                ...theme.padding(0.5),
                borderRadius: theme.radius,
                userSelect: "none",
                ...(disabled
                    ? {opacity: 0.5, cursor: "not-allowed"}
                    : {cursor: "pointer", hover: {backgroundColor: theme.colors.surfaceHover}}),
                ...style
            }}
        >
            <div
                style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: boxSize,
                    height: boxSize,
                    flexShrink: 0,
                    borderRadius: theme.spacing(0.5),
                    ...(value
                        ? {backgroundColor: theme.colors.primary}
                        : {borderWidth: 1, borderColor: theme.colors.textMuted})
                }}
            >
                {value && <CheckIcon size={12} color={theme.colors.primaryContrast} />}
            </div>
            {typeof label === "string" ? <Typography>{label}</Typography> : label}
        </div>
    );
};
