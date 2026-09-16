import {Box, List, ListItem, ListItemButton, ListItemText, Stack, Typography} from "@mui/material";
import {type ReactNode, useState} from "react";
import {useTranslation} from "react-i18next";

import {useDb} from "../db/useDb.ts";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {SidebarLayout, sidebarInnerWidth} from "../ui/SidebarLayout.tsx";

import {CharacterPortrait} from "./CharacterPortrait.tsx";
import {MemoriesDialog} from "./MemoriesDialog.tsx";
import {PortraitAvatar} from "./PortraitAvatar.tsx";

const sidebarPadding = 2;
/** The portrait fills the sidebar between its padding. */
const portraitWidth = sidebarInnerWidth - 2 * 8 * sidebarPadding;

type CharacterLayoutProps = {
    character: {id: string; name: string; subtitle: string; avatarImageId: string | null};
    /** Who the user plays, shown small at the bottom of the sidebar when a conversation has one. */
    persona?: {name: string; avatarImageId: string | null};
    /** Where the sidebar's back button goes. */
    backTo: string;
    /** History state for the back button's navigation, whatever the page it goes to expects. */
    backState?: unknown;
    /**
     * Whether the lore and images facts link to their pages. Off in a conversation, where leaving it by a sidebar row
     * would be a surprise; the memories fact opens a dialog and is always clickable.
     */
    linkFacts?: boolean;
    /** The main column: header, content and whatever sits under it. */
    children: ReactNode;
};

/**
 * The pages about one character: the character's portrait in the sidebar, the page beside it. The sidebar carries the
 * character's identity and a few facts about it, so the header beside it only needs the page's own title and actions.
 */
export const CharacterLayout = ({
    character,
    persona,
    backTo,
    backState,
    linkFacts = false,
    children
}: CharacterLayoutProps) => {
    const {t} = useTranslation();
    return (
        <SidebarLayout
            title={character.name}
            backTo={backTo}
            backState={backState}
            sidebarTestId="portrait-sidebar"
            sidebar={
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
                    <CharacterFacts characterId={character.id} characterName={character.name} link={linkFacts} />
                    {persona && (
                        <>
                            {/* Pushes the persona to the bottom of the sidebar while there is room, so the character stands
                            alone. */}
                            <Box sx={{flexGrow: 1}} />
                            <Stack direction="row" spacing={1.5} sx={{alignItems: "center"}} data-testid="persona-row">
                                <PortraitAvatar imageId={persona.avatarImageId} name={persona.name} />
                                <Typography variant="body2" color="text.secondary" noWrap>
                                    {t("character.asPersona", {name: persona.name})}
                                </Typography>
                            </Stack>
                        </>
                    )}
                </ScrollArea>
            }
        >
            {children}
        </SidebarLayout>
    );
};

/** A label with its count, opening what it counts where there is somewhere to go. */
const FactRow = ({
    id,
    label,
    count,
    href,
    onClick
}: {
    /** Names the row's test id. */
    id: string;
    label: string;
    count: number;
    href?: string;
    onClick?: () => void;
}) => {
    const content = (
        <>
            <ListItemText primary={label} />
            <Typography variant="body2" color="text.secondary">
                {count}
            </Typography>
        </>
    );
    const sx = {px: 0.5, borderBottom: 1, borderColor: "divider"};
    const testId = `fact-${id}`;
    if (href) {
        return (
            <ListItemButton href={href} sx={sx} data-testid={testId}>
                {content}
            </ListItemButton>
        );
    }
    if (onClick) {
        return (
            <ListItemButton onClick={onClick} sx={sx} data-testid={testId}>
                {content}
            </ListItemButton>
        );
    }
    return (
        <ListItem sx={sx} data-testid={testId}>
            {content}
        </ListItem>
    );
};

/** What there is of the character: how much has been talked, remembered, written down and pictured. */
const CharacterFacts = ({
    characterId,
    characterName,
    link
}: {
    characterId: string;
    characterName: string;
    link: boolean;
}) => {
    const db = useDb("characterImage", "characterLorebook", "conversation", "loreEntry", "memory");
    const [showingMemories, setShowingMemories] = useState(false);
    const {t} = useTranslation();

    const {count: conversations} = db.findUnique(
        db.query
            .selectFrom("conversation")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("characterId", "=", characterId)
    );
    const {count: memories} = db.findUnique(
        db.query
            .selectFrom("memory")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("characterId", "=", characterId)
    );
    const {count: loreEntries} = db.findUnique(
        db.query
            .selectFrom("loreEntry")
            .innerJoin("characterLorebook", "characterLorebook.lorebookId", "loreEntry.lorebookId")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("characterLorebook.characterId", "=", characterId)
    );
    const {count: images} = db.findUnique(
        db.query
            .selectFrom("characterImage")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("characterId", "=", characterId)
    );

    return (
        <>
            <List dense disablePadding sx={{borderTop: 1, borderColor: "divider"}} data-testid="character-facts">
                <FactRow id="conversations" label={t("character.facts.conversations")} count={conversations} />
                <FactRow
                    id="memories"
                    label={t("character.facts.memories")}
                    count={memories}
                    onClick={() => setShowingMemories(true)}
                />
                <FactRow
                    id="lore"
                    label={t("character.facts.lore")}
                    count={loreEntries}
                    href={link ? `/characters/${characterId}/lore` : undefined}
                />
                <FactRow
                    id="images"
                    label={t("character.facts.images")}
                    count={images}
                    href={link ? `/characters/${characterId}/edit` : undefined}
                />
            </List>
            {showingMemories && (
                <MemoriesDialog
                    characterId={characterId}
                    characterName={characterName}
                    onClose={() => setShowingMemories(false)}
                />
            )}
        </>
    );
};
