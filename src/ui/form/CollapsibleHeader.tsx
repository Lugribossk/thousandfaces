import {Box, ButtonBase, Stack, Typography} from "@mui/material";
import React, {type ReactNode} from "react";

import {ChevronDownIcon, ChevronRightIcon} from "../icons/Icons.tsx";

/** The one-line row a CollapsibleSection and a CollapsibleField fold into, which clicking anywhere on expands. */
export const CollapsibleHeader: React.FunctionComponent<{
    label: string;
    expanded: boolean;
    onToggle: () => void;
    /** What the folded-away content amounts to, shown after the label until it is expanded. */
    summary?: string;
    /** Greys the row out, for a part that is switched off. */
    dimmed?: boolean;
    /** Shown at the trailing edge inside the button, e.g. a token count. */
    children?: ReactNode;
    /** Controls beside the button, which cannot go inside it since nested buttons are invalid. */
    action?: ReactNode;
    /** Goes on the button. */
    testId?: string;
    summaryTestId?: string;
}> = ({label, expanded, onToggle, summary, dimmed = false, children, action, testId, summaryTestId}) => (
    <Stack direction="row" sx={{alignItems: "center"}}>
        <ButtonBase
            onClick={onToggle}
            disableRipple
            sx={{
                flexGrow: 1,
                minWidth: 0,
                justifyContent: "flex-start",
                textAlign: "left",
                gap: 1,
                px: 1.5,
                py: 1.25,
                borderRadius: 1,
                color: dimmed ? "text.disabled" : "text.primary",
                "&:hover": {bgcolor: "action.hover"}
            }}
            aria-expanded={expanded}
            data-testid={testId}
        >
            {expanded && <ChevronDownIcon fontSize="small" sx={{flexShrink: 0}} />}
            {!expanded && <ChevronRightIcon fontSize="small" sx={{flexShrink: 0}} />}
            <Typography variant="body2" sx={{flexShrink: 0, fontWeight: "medium"}}>
                {label}
            </Typography>
            {!expanded && summary !== undefined && (
                <Typography
                    variant="body2"
                    color={dimmed ? "text.disabled" : "text.secondary"}
                    noWrap
                    sx={{flexGrow: 1, minWidth: 0, fontStyle: "italic"}}
                    data-testid={summaryTestId}
                >
                    {summary}
                </Typography>
            )}
            {/* Without a summary to fill the row, this keeps the trailing content at the far edge. */}
            {(expanded || summary === undefined) && <Box sx={{flexGrow: 1}} />}
            {children}
        </ButtonBase>
        {action}
    </Stack>
);
