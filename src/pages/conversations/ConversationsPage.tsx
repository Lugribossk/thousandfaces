import {Box, Card, CardActionArea, InputAdornment, Stack, Typography} from "@mui/material";
import {sql} from "kysely";
import {type ReactNode, useDeferredValue, useState} from "react";

import {formatDbTimestamp} from "../../data/timestamps.ts";
import {useDb} from "../../db/useDb.ts";
import {resolveMacros} from "../../prompt/macros.ts";
import {EmptyState} from "../../ui/EmptyState.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {SearchIcon} from "../../ui/icons/Icons.tsx";
import {LibraryLayout} from "../LibraryLayout.tsx";
import {PortraitAvatar} from "../PortraitAvatar.tsx";

/** How much of the message before the match is kept in the preview, so the match itself stays in view. */
const previewLeadCharacters = 40;

/**
 * Case-insensitive substring match in SQL. A plain scan is fast enough for a local database of a few thousand messages
 * and needs no index kept in step with edits and branches; lower() folds ASCII only, like LIKE would.
 */
const contains = (column: string, searchText: string) =>
    sql<boolean>`instr(lower(${sql.ref(column)}), ${searchText.toLowerCase()}) > 0`;

/** The message text around the first match, with the match itself in bold, or its start when nothing matches. */
const preview = (content: string, searchText: string): ReactNode => {
    const text = content.replace(/\s+/g, " ").trim();
    const index = searchText === "" ? -1 : text.toLowerCase().indexOf(searchText.toLowerCase());
    if (index === -1) {
        return text;
    }
    const start = Math.max(0, index - previewLeadCharacters);
    return (
        <>
            {start > 0 && "…"}
            {text.slice(start, index)}
            <Box component="strong" sx={{color: "text.primary"}}>
                {text.slice(index, index + searchText.length)}
            </Box>
            {text.slice(index + searchText.length)}
        </>
    );
};

/** Every conversation with every character, the most recently active first, filtered by what was said in them. */
export const ConversationsPage = () => {
    const db = useDb("character", "conversation", "image", "message", "persona");
    const [input, setInput] = useState("");
    // Lets the input keep up with typing while the scan over the messages runs on the previous value.
    const searchText = useDeferredValue(input.trim());
    const searching = searchText !== "";

    const conversations = db.findAll(
        db.query
            .selectFrom("conversation")
            .innerJoin("character", "character.id", "conversation.characterId")
            .leftJoin("persona", "persona.id", "conversation.personaId")
            .select(eb => [
                "conversation.id",
                "conversation.name",
                "conversation.createdAt",
                "character.name as characterName",
                "character.avatarImageId",
                "persona.name as personaName",
                eb
                    .selectFrom("message")
                    .select(eb2 => eb2.fn.max("message.createdAt").as("x"))
                    .whereRef("message.conversationId", "=", "conversation.id")
                    .as("lastMessageAt"),
                // The newest message on any branch that matches, or simply the newest when not searching.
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

    return (
        <LibraryLayout active="conversations">
            <PageHeader title="Conversations" variant="h3">
                <TextField
                    value={input}
                    onChange={setInput}
                    size="small"
                    placeholder="Search messages"
                    autoFocus
                    testId="conversation-search"
                    sx={{width: 320}}
                    slotProps={{
                        input: {
                            startAdornment: (
                                <InputAdornment position="start">
                                    <SearchIcon fontSize="small" />
                                </InputAdornment>
                            )
                        }
                    }}
                />
            </PageHeader>
            {conversations.length === 0 && !searching && <EmptyState>No conversations yet.</EmptyState>}
            {conversations.length === 0 && searching && <EmptyState>No conversations mention that.</EmptyState>}
            {conversations.length > 0 && (
                <ScrollArea spacing={2} padding={2} maxWidth="md" data-testid="conversation-list">
                    {conversations.map(conversation => {
                        const names = {char: conversation.characterName, user: conversation.personaName ?? "User"};
                        return (
                            <Card key={conversation.id}>
                                <CardActionArea href={`/conversations/${conversation.id}`}>
                                    <Stack direction="row" spacing={1.5} sx={{alignItems: "center", px: 1.5, py: 1}}>
                                        <PortraitAvatar
                                            imageId={conversation.avatarImageId}
                                            name={conversation.characterName}
                                            size={48}
                                        />
                                        <Box sx={{minWidth: 0, flexGrow: 1}}>
                                            <Typography variant="subtitle1" noWrap sx={{lineHeight: 1.3}}>
                                                {conversation.name}
                                            </Typography>
                                            <Typography variant="body2" color="text.secondary" noWrap>
                                                {`${conversation.characterName} · ${formatDbTimestamp(conversation.lastMessageAt ?? conversation.createdAt)}`}
                                            </Typography>
                                            {conversation.previewContent !== null && (
                                                <Typography
                                                    variant="body2"
                                                    color="text.secondary"
                                                    noWrap
                                                    data-testid="conversation-preview"
                                                >
                                                    {preview(
                                                        resolveMacros(conversation.previewContent, names),
                                                        searchText
                                                    )}
                                                </Typography>
                                            )}
                                        </Box>
                                    </Stack>
                                </CardActionArea>
                            </Card>
                        );
                    })}
                </ScrollArea>
            )}
        </LibraryLayout>
    );
};
