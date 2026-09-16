import {Box, ButtonBase, Collapse, Divider, Stack, Typography} from "@mui/material";
import {type ReactNode, useState} from "react";

import {ChevronDownIcon, ChevronRightIcon} from "../icons/Icons.tsx";

type CollapsibleSectionProps = {
    label: string;
    /** What the section currently amounts to, shown in the header while collapsed. */
    summary: string;
    children: ReactNode;
    /** Goes on the header button. */
    testId?: string;
};

/** A group of controls folded into a one-line header like a CollapsibleField, for options that are rarely changed. */
export const CollapsibleSection = ({label, summary, children, testId}: CollapsibleSectionProps) => {
    const [expanded, setExpanded] = useState(false);

    return (
        <Box sx={{border: 1, borderColor: "divider", borderRadius: 1}}>
            <ButtonBase
                onClick={() => setExpanded(!expanded)}
                disableRipple
                sx={{
                    width: "100%",
                    justifyContent: "flex-start",
                    textAlign: "left",
                    gap: 1,
                    px: 1.5,
                    py: 1.25,
                    borderRadius: 1,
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
                {!expanded && (
                    <Typography
                        variant="body2"
                        color="text.secondary"
                        noWrap
                        sx={{flexGrow: 1, minWidth: 0, fontStyle: "italic"}}
                    >
                        {summary}
                    </Typography>
                )}
            </ButtonBase>
            <Divider />
            <Collapse in={expanded}>
                <Stack sx={{p: 1.5}}>{children}</Stack>
            </Collapse>
        </Box>
    );
};
