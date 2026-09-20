import {Box, Collapse, Divider, Stack} from "@mui/material";
import React, {type ReactNode, useState} from "react";

import {CollapsibleHeader} from "./CollapsibleHeader.tsx";

/** A group of controls folded into a one-line header like a CollapsibleField, for options that are rarely changed. */
export const CollapsibleSection: React.FunctionComponent<{
    label: string;
    /** What the section currently amounts to, shown in the header while collapsed. */
    summary: string;
    children: ReactNode;
    /** Goes on the header button. */
    testId?: string;
}> = ({label, summary, children, testId}) => {
    const [expanded, setExpanded] = useState(false);

    return (
        <Box sx={{border: 1, borderColor: "divider", borderRadius: 1}}>
            <CollapsibleHeader
                label={label}
                summary={summary}
                expanded={expanded}
                onToggle={() => setExpanded(!expanded)}
                testId={testId}
            />
            <Divider />
            <Collapse in={expanded}>
                <Stack sx={{p: 1.5}}>{children}</Stack>
            </Collapse>
        </Box>
    );
};
