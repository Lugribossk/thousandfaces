import {Stack} from "@mui/material";
import type {ReactNode} from "react";

import {PageHeader} from "./PageHeader.tsx";
import {useDocumentTitle} from "./useDocumentTitle.ts";

const sidebarWidth = 280;
const sidebarBorderWidth = 1;
/** What is left for the sidebar's content, since the width includes the border. */
export const sidebarInnerWidth = sidebarWidth - sidebarBorderWidth;

type SidebarLayoutProps = {
    /** The sidebar header's title. */
    title: string;
    /** Where the sidebar header's back button goes. No button without it. */
    backTo?: string;
    /** History state for the back button's navigation, whatever the page it goes to expects. */
    backState?: unknown;
    /** Greys out the back button and explains why in its tooltip. */
    backDisabledReason?: string;
    /** Shown at the trailing edge of the sidebar header. */
    headerActions?: ReactNode;
    /** The sidebar below its header, e.g. a ScrollArea with a list. */
    sidebar: ReactNode;
    sidebarTestId?: string;
    /** The main column: its own header, content and whatever sits under it. */
    children: ReactNode;
};

/**
 * A fixed sidebar with a header beside the main column. The sidebar has the header with the back button, so the header in
 * the main column only needs the page's own title, and the two line up at the same height. The title names the window too,
 * since every page has one of these and it says what the page is about.
 */
export const SidebarLayout = ({
    title,
    backTo,
    backState,
    backDisabledReason,
    headerActions,
    sidebar,
    sidebarTestId,
    children
}: SidebarLayoutProps) => {
    useDocumentTitle(title);
    return (
        <Stack direction="row" sx={{flexGrow: 1, minHeight: 0}}>
            <Stack
                sx={{width: sidebarWidth, flexShrink: 0, borderRight: sidebarBorderWidth, borderColor: "divider"}}
                data-testid={sidebarTestId}
            >
                <PageHeader
                    title={title}
                    backTo={backTo}
                    backState={backState}
                    backDisabledReason={backDisabledReason}
                    variant="h3"
                >
                    {headerActions}
                </PageHeader>
                {sidebar}
            </Stack>
            <Stack sx={{flexGrow: 1, minWidth: 0}}>{children}</Stack>
        </Stack>
    );
};
