import {Box, Stack, Typography} from "@mui/material";
import type {ReactNode} from "react";

import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {CharacterPortrait} from "../CharacterPortrait.tsx";
import {PortraitAvatar} from "../PortraitAvatar.tsx";

const sidebarWidth = 280;
const sidebarPadding = 2;
const sidebarBorderWidth = 1;
/** The portrait fills the sidebar between its padding, minus the border since the width includes it. */
const portraitWidth = sidebarWidth - 2 * 8 * sidebarPadding - sidebarBorderWidth;

type ConversationLayoutProps = {
    character: {name: string; subtitle: string; avatarImageId: string | null};
    /** Who the user plays, shown small under the portrait. */
    persona: {name: string; avatarImageId: string | null};
    /** Where the sidebar's back button goes, the character page. */
    backTo: string;
    /** The main column: header, content and composer. */
    children: ReactNode;
};

/**
 * The two-column layout of the conversation pages: the character in a sidebar with the persona under it, the page beside
 * it. Like the settings page, the sidebar has the header with the back button, so the header beside it only needs the
 * page's own title, and the two line up at the same height.
 */
export const ConversationLayout = ({character, persona, backTo, children}: ConversationLayoutProps) => (
    <Stack direction="row" sx={{flexGrow: 1, minHeight: 0}}>
        <Stack
            sx={{width: sidebarWidth, flexShrink: 0, borderRight: sidebarBorderWidth, borderColor: "divider"}}
            data-testid="portrait-sidebar"
        >
            <PageHeader title={character.name} backTo={backTo} variant="h3" />
            <ScrollArea spacing={1.5} padding={sidebarPadding} sx={{overflowX: "hidden"}}>
                <CharacterPortrait
                    imageId={character.avatarImageId}
                    name={character.name}
                    width={portraitWidth}
                    testId="portrait"
                />
                {character.subtitle.trim() !== "" && (
                    <Typography variant="body2" color="text.secondary">
                        {character.subtitle}
                    </Typography>
                )}
                {/* Pushes the persona to the bottom of the sidebar while there is room, so the character stands alone. */}
                <Box sx={{flexGrow: 1}} />
                <Stack direction="row" spacing={1.5} sx={{alignItems: "center"}} data-testid="persona-row">
                    <PortraitAvatar imageId={persona.avatarImageId} name={persona.name} />
                    <Typography variant="body2" color="text.secondary" noWrap>
                        {`as ${persona.name}`}
                    </Typography>
                </Stack>
            </ScrollArea>
        </Stack>
        <Stack sx={{flexGrow: 1, minWidth: 0}}>{children}</Stack>
    </Stack>
);
