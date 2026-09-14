import {useDeferredValue, useState} from "react";
import {useHistoryState} from "wouter/use-browser-location";

import {useDb} from "../../db/useDb.ts";
import {EmptyState} from "../../ui/EmptyState.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {SearchField} from "../../ui/form/SearchField.tsx";
import {ConversationList, findConversations} from "../ConversationList.tsx";
import {LibraryLayout} from "../LibraryLayout.tsx";
import type {ConversationPageState} from "../conversation/ConversationPage.tsx";

/** What a back link to this page may leave in the history state. */
type ConversationsPageState = {
    /** The search to start with. */
    search: string;
};

/** Every conversation with every character, the most recently active first, filtered by what was said in them. */
export const ConversationsPage = () => {
    const db = useDb("character", "conversation", "image", "message", "persona");
    // Coming back from a conversation opened here, the search is as it was left.
    const [input, setInput] = useState(useHistoryState<ConversationsPageState | null>()?.search ?? "");
    // Lets the input keep up with typing while the scan over the messages runs on the previous value.
    const searchText = useDeferredValue(input.trim());
    const searching = searchText !== "";

    const conversations = findConversations(db, {searchText});

    return (
        <LibraryLayout active="conversations">
            <PageHeader title="Conversations" variant="h3">
                <SearchField
                    value={input}
                    onChange={setInput}
                    placeholder="Search messages"
                    autoFocus
                    testId="conversation-search"
                />
            </PageHeader>
            {conversations.length === 0 && !searching && <EmptyState>No conversations yet.</EmptyState>}
            {conversations.length === 0 && searching && <EmptyState>No conversations mention that.</EmptyState>}
            {conversations.length > 0 && (
                <ConversationList
                    conversations={conversations}
                    searchText={searchText}
                    showCharacter
                    hrefState={
                        {
                            backTo: "/conversations",
                            backState: {search: input} satisfies ConversationsPageState
                        } satisfies ConversationPageState
                    }
                />
            )}
        </LibraryLayout>
    );
};
