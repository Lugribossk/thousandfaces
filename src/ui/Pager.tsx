import {IconButton, Typography, useTheme} from "@mui/material";

import {ChevronLeftIcon, ChevronRightIcon} from "./icons/Icons.tsx";

export type PagerProps = {
    index: number;
    count: number;
    onChange: (index: number) => void;
    disabled?: boolean;
    /** Kept at the disabled opacity until hovered, for controls that should stay quiet, e.g. on older messages. */
    dim?: boolean;
    /** Prefix for the test ids of the two buttons and the position, e.g. "swipe" gives "swipe-previous". */
    testId?: string;
};

/** Previous and next buttons around "2 / 5", for stepping through alternatives. Meant for a row Stack. */
export const Pager = ({index, count, onChange, disabled = false, dim = false, testId}: PagerProps) => {
    const theme = useTheme();
    // Disabled buttons already have the opacity, so dimming only the enabled ones keeps the row even.
    const quiet = (isDisabled: boolean) =>
        dim && !isDisabled ? {opacity: theme.palette.action.disabledOpacity, "&:hover": {opacity: 1}} : {};
    const atFirst = index === 0 || disabled;
    const atLast = index === count - 1 || disabled;

    return (
        <>
            <IconButton
                size="small"
                onClick={() => onChange(index - 1)}
                disabled={atFirst}
                sx={quiet(atFirst)}
                data-testid={testId && `${testId}-previous`}
            >
                <ChevronLeftIcon fontSize="inherit" />
            </IconButton>
            <Typography
                variant="caption"
                color="text.secondary"
                sx={{
                    fontVariantNumeric: "tabular-nums",
                    ...(dim ? {opacity: theme.palette.action.disabledOpacity} : {})
                }}
                data-testid={testId && `${testId}-position`}
            >
                {`${index + 1} / ${count}`}
            </Typography>
            <IconButton
                size="small"
                onClick={() => onChange(index + 1)}
                disabled={atLast}
                sx={quiet(atLast)}
                data-testid={testId && `${testId}-next`}
            >
                <ChevronRightIcon fontSize="inherit" />
            </IconButton>
        </>
    );
};
