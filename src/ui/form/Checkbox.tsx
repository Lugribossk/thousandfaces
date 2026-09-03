import type {ReactNode} from "react";

import {Typography} from "../Typography.tsx";
import {CheckIcon} from "../icons/Icons.tsx";
import {useTheme} from "../theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "../theme/sx.ts";

export type CheckboxProps = {
    value: boolean;
    onChange: (value: boolean) => void;
    /** A string renders as body Typography; pass a node to take over. The whole row toggles. */
    label?: ReactNode;
    disabled?: boolean;
    style?: Sx;
    testId?: string;
};

const boxSize = 16;

export const Checkbox = ({value, onChange, label, disabled = false, style, testId}: CheckboxProps) => {
    const theme = useTheme();

    return (
        <div
            onClick={disabled ? undefined : () => onChange(!value)}
            testId={testId}
            style={resolveSx(theme, {
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                alignSelf: "flex-start",
                gap: 1,
                p: 0.5,
                borderRadius: theme.shape.borderRadius,
                userSelect: "none",
                ...(disabled
                    ? {opacity: theme.palette.action.disabledOpacity, cursor: "default"}
                    : {cursor: "pointer", hover: {bgcolor: "action.hover"}, active: {bgcolor: "action.focus"}}),
                ...style
            })}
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
                        ? {backgroundColor: theme.palette.primary.main}
                        : {borderWidth: 1, borderColor: theme.palette.text.secondary})
                }}
            >
                {value && <CheckIcon size={12} color={theme.palette.primary.contrastText} />}
            </div>
            {typeof label === "string" ? <Typography>{label}</Typography> : label}
        </div>
    );
};
