import {Box, Card, CardActionArea, Stack, Typography} from "@mui/material";
import {sql} from "kysely";
import type {ReactNode} from "react";
import {useTranslation} from "react-i18next";

import {formatDbTimestamp} from "../data/timestamps.ts";
import type {Database} from "../db/Database.ts";
import type {DB} from "../db/schema.ts";
import {resolveMacros} from "../prompt/macros.ts";
import {ScrollArea} from "../ui/ScrollArea.tsx";

import {PortraitAvatar} from "./PortraitAvatar.tsx";

/** How much of the message before the match is kept in the preview, so the match itself stays in view. */
const previewLeadCharacters = 40;

/**
 * Case-insensitive substring match in SQL. A plain scan is fast enough for a local database of a few thousand messages
 * and needs no index kept in step with edits and branches; lower() folds ASCII only, like LIKE would.
 */
const contains = (column: string, searchText: string) =>
    sql<boolean>`instr(lower(${sql.ref(column)}), ${searchText.toLowerCase()}) > 0`;

/**
 * The message text around the first match, with the match itself in bold, or its start when nothing matches. The
 * asterisks around actions are markup and are dropped, like the message itself shows them.
 */
const preview = (content: string, searchText: string): ReactNode => {
    const text = content.replaceAll("*", "").replace(/\s+/g, " ").trim();
    const index = searchText === "" ? -1 : text.toLowerCase().indexOf(searchText.toLowerCase());
    if (index === -1) {
        return text;
    }
    const start = Math.max(0, index - previewLeadCharacters);
    return (
        <>
            {start > 0 && "…"}
            {text.slice(start, index)}
            <Box component="strong" sx={{color: "primary.main"}}>
                {text.slice(index, index + searchText.length)}
            </Box>
            {text.slice(index + searchText.length)}
        </>
    );
};

type Filter = {
    /** Only this character's conversations. */
    characterId?: string;
    /** Only conversations whose name or messages contain this; empty for all. */
    searchText?: string;
};

/**
 * Conversations with what the list shows about them, the most recently active first. The preview is the newest message
 * on any branch, or the newest matching one when searching. Only the messages on the active branch are counted, not
 * the swiped-away alternatives: walking up from each leaf in SQL avoids loading every message just to count them.
 */
export const findConversations = (
    db: Database<Pick<DB, "character" | "conversation" | "message" | "persona">>,
    {characterId, searchText = ""}: Filter
) => {
    const searching = searchText !== "";
    return db.findAll(
        db.query
            .withRecursive("path(conversationId, id, parentId)", qb =>
                qb
                    .selectFrom("conversation")
                    .innerJoin("message", "message.id", "conversation.activeLeafId")
                    .select(["conversation.id as conversationId", "message.id", "message.parentId"])
                    .$if(characterId !== undefined, q => q.where("conversation.characterId", "=", characterId!))
                    .unionAll(step =>
                        step
                            .selectFrom("path")
                            .innerJoin("message", "message.id", "path.parentId")
                            .select(["path.conversationId", "message.id", "message.parentId"])
                    )
            )
            .selectFrom("conversation")
            .innerJoin("character", "character.id", "conversation.characterId")
            .leftJoin("persona", "persona.id", "conversation.personaId")
            .leftJoin(
                eb =>
                    eb
                        .selectFrom("path")
                        .select(["path.conversationId", eb2 => eb2.fn.countAll<number>().as("count")])
                        .groupBy("path.conversationId")
                        .as("counts"),
                join => join.onRef("counts.conversationId", "=", "conversation.id")
            )
            .select(eb => [
                "conversation.id",
                "conversation.name",
                "conversation.createdAt",
                "character.name as characterName",
                "character.avatarImageId",
                "persona.name as personaName",
                "counts.count as messageCount",
                eb
                    .selectFrom("message")
                    .select(eb2 => eb2.fn.max("message.createdAt").as("x"))
                    .whereRef("message.conversationId", "=", "conversation.id")
                    .as("lastMessageAt"),
                eb
                    .selectFrom("message")
                    .select("message.content")
                    .whereRef("message.conversationId", "=", "conversation.id")
                    .where("message.content", "is not", null)
                    .$if(searching, qb => qb.where(contains("message.content", searchText)))
                    .orderBy("message.createdAt", "desc")
                    .limit(1)
                    .as("previewContent")
            ])
            .$if(characterId !== undefined, qb => qb.where("conversation.characterId", "=", characterId!))
            .$if(searching, qb =>
                qb.where(eb =>
                    eb.or([
                        contains("conversation.name", searchText),
                        eb.exists(
                            eb
                                .selectFrom("message")
                                .select("message.id")
                                .whereRef("message.conversationId", "=", "conversation.id")
                                .where(contains("message.content", searchText))
                        )
                    ])
                )
            )
            .orderBy(sql`coalesce(${sql.ref("lastMessageAt")}, ${sql.ref("conversation.createdAt")})`, "desc")
    );
};

type ConversationListProps = {
    conversations: ReturnType<typeof findConversations>;
    /** Highlighted in the previews. */
    searchText?: string;
    /** Whether each card names and pictures its character, which a list of one character's conversations need not. */
    showCharacter: boolean;
    /** Left in the history entry each card's link creates, see ConversationPageState. */
    hrefState?: unknown;
};

/** The scrolling list of conversation cards: name, when last active and a line of the latest message. */
export const ConversationList = ({conversations, searchText = "", showCharacter, hrefState}: ConversationListProps) => {
    const {t} = useTranslation();
    return (
        <ScrollArea spacing={2} padding={2} maxWidth="md" data-testid="conversation-list">
            {conversations.map(conversation => {
                const names = {
                    char: conversation.characterName,
                    user: conversation.personaName ?? t("persona.fallbackName")
                };
                const facts = [
                    ...(showCharacter ? [conversation.characterName] : []),
                    formatDbTimestamp(conversation.lastMessageAt ?? conversation.createdAt),
                    t("conversations.messageCount", {count: conversation.messageCount ?? 0})
                ].join(" · ");
                return (
                    <Card key={conversation.id}>
                        <CardActionArea href={`/conversations/${conversation.id}`} hrefState={hrefState}>
                            <Stack direction="row" spacing={2} sx={{alignItems: "center", px: 2, py: 1.5}}>
                                {showCharacter && (
                                    <PortraitAvatar
                                        imageId={conversation.avatarImageId}
                                        name={conversation.characterName}
                                        size={56}
                                    />
                                )}
                                <Stack spacing={0.25} sx={{minWidth: 0, flexGrow: 1}}>
                                    {/* The name leads, the facts step back, and the preview is what the story reads like. */}
                                    <Typography variant="subtitle1" noWrap sx={{lineHeight: 1.3, fontWeight: "medium"}}>
                                        {conversation.name}
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary" noWrap>
                                        {facts}
                                    </Typography>
                                    {conversation.previewContent !== null && (
                                        <Typography variant="body2" noWrap data-testid="conversation-preview">
                                            {preview(resolveMacros(conversation.previewContent, names), searchText)}
                                        </Typography>
                                    )}
                                </Stack>
                            </Stack>
                        </CardActionArea>
                    </Card>
                );
            })}
        </ScrollArea>
    );
};
