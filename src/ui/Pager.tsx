import {IconButton, Typography} from "@mui/material";
import React from "react";

import {ChevronLeftIcon, ChevronRightIcon} from "./icons/Icons.tsx";

/** Previous and next buttons around "2 / 5", for stepping through alternatives. Meant for a row Stack. */
export const Pager: React.FunctionComponent<{
    index: number;
    count: number;
    onChange: (index: number) => void;
    disabled?: boolean;
    /** Prefix for the test ids of the two buttons and the position, e.g. "swipe" gives "swipe-previous". */
    testId?: string;
}> = ({index, count, onChange, disabled = false, testId}) => {
    const atFirst = index === 0 || disabled;
    const atLast = index === count - 1 || disabled;

    return (
        <>
            <IconButton
                size="small"
                onClick={() => onChange(index - 1)}
                disabled={atFirst}
                data-testid={testId && `${testId}-previous`}
            >
                <ChevronLeftIcon fontSize="inherit" />
            </IconButton>
            <Typography
                variant="caption"
                color="text.secondary"
                sx={{fontVariantNumeric: "tabular-nums"}}
                data-testid={testId && `${testId}-position`}
            >
                {`${index + 1} / ${count}`}
            </Typography>
            <IconButton
                size="small"
                onClick={() => onChange(index + 1)}
                disabled={atLast}
                data-testid={testId && `${testId}-next`}
            >
                <ChevronRightIcon fontSize="inherit" />
            </IconButton>
        </>
    );
};
