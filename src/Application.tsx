import {CircularProgress} from "@mui/material";
import React, {Suspense} from "react";
import {Redirect, Route, Router, Switch} from "wouter";
import {useHashLocation} from "wouter/use-hash-location";

import {useDb} from "./db/useDb.ts";
import {ServerStartingIndicator} from "./pages/ServerStartingIndicator.tsx";
import {CharacterEditPage} from "./pages/characters/CharacterEditPage.tsx";
import {CharacterLorePage} from "./pages/characters/CharacterLorePage.tsx";
import {CharacterPage} from "./pages/characters/CharacterPage.tsx";
import {CharactersPage} from "./pages/characters/CharactersPage.tsx";
import {SuggestCharacterPage} from "./pages/characters/SuggestCharacterPage.tsx";
import {ConversationPage} from "./pages/conversation/ConversationPage.tsx";
import {NewConversationPage} from "./pages/conversation/NewConversationPage.tsx";
import {ConversationsPage} from "./pages/conversations/ConversationsPage.tsx";
import {LorebookPage} from "./pages/lorebooks/LorebookPage.tsx";
import {LorebooksPage} from "./pages/lorebooks/LorebooksPage.tsx";
import {PersonaEditPage} from "./pages/personas/PersonaEditPage.tsx";
import {PersonasPage} from "./pages/personas/PersonasPage.tsx";
import {SettingsPage} from "./pages/settings/SettingsPage.tsx";
import {SetupPage} from "./pages/settings/SetupPage.tsx";
import {ErrorBoundary} from "./ui/ErrorBoundary.tsx";
import {TitleBar} from "./ui/TitleBar.tsx";

/** A fresh install lands on the setup page until it has a text model, since nothing else works without one. */
const HomePage: React.FunctionComponent = () => {
    const db = useDb("connection");
    const {count} = db.findUnique(
        db.query
            .selectFrom("connection")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("type", "=", "text")
    );
    if (count === 0) {
        return <Redirect to="/setup" replace />;
    }
    return <CharactersPage />;
};

export const Application: React.FunctionComponent = () => (
    <>
        <TitleBar>
            <ServerStartingIndicator />
        </TitleBar>
        <ErrorBoundary>
            <Suspense fallback={<CircularProgress sx={{m: "auto"}} />}>
                <Router hook={useHashLocation}>
                    <Switch>
                        <Route path="/" component={HomePage} />
                        <Route path="/setup" component={SetupPage} />
                        <Route path="/characters/new" component={CharacterEditPage} />
                        <Route path="/characters/suggest" component={SuggestCharacterPage} />
                        <Route path="/characters/:characterId" component={CharacterPage} />
                        {/* Keyed so the form starts over when the route changes from one character to another. */}
                        <Route path="/characters/:characterId/edit">
                            {params => <CharacterEditPage key={params.characterId} />}
                        </Route>
                        <Route path="/characters/:characterId/lore" component={CharacterLorePage} />
                        <Route path="/characters/:characterId/new" component={NewConversationPage} />
                        <Route path="/conversations" component={ConversationsPage} />
                        <Route path="/conversations/:conversationId" component={ConversationPage} />
                        <Route path="/lorebooks" component={LorebooksPage} />
                        <Route path="/lorebooks/:lorebookId" component={LorebookPage} />
                        <Route path="/personas" component={PersonasPage} />
                        <Route path="/personas/new" component={PersonaEditPage} />
                        <Route path="/personas/:personaId/edit">
                            {params => <PersonaEditPage key={params.personaId} />}
                        </Route>
                        <Route path="/settings/:category" component={SettingsPage} />
                        <Route path="/settings">
                            <Redirect to="/settings/connections" replace />
                        </Route>
                        <Route>
                            <Redirect to="/" replace />
                        </Route>
                    </Switch>
                </Router>
            </Suspense>
        </ErrorBoundary>
    </>
);
