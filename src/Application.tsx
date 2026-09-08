import {CircularProgress} from "@mui/material";
import {Suspense} from "react";
import {Redirect, Route, Router, Switch} from "wouter";
import {useHashLocation} from "wouter/use-hash-location";

import {useDb} from "./db/DatabaseProvider.ts";
import {CharacterEditPage} from "./pages/characters/CharacterEditPage.tsx";
import {CharacterLorePage} from "./pages/characters/CharacterLorePage.tsx";
import {CharactersPage} from "./pages/characters/CharactersPage.tsx";
import {ConversationPage} from "./pages/conversation/ConversationPage.tsx";
import {NewConversationPage} from "./pages/conversation/NewConversationPage.tsx";
import {PersonaEditPage} from "./pages/personas/PersonaEditPage.tsx";
import {PersonasPage} from "./pages/personas/PersonasPage.tsx";
import {SettingsPage} from "./pages/settings/SettingsPage.tsx";
import {SetupPage} from "./pages/settings/SetupPage.tsx";
import {ThemesPage} from "./pages/themes/ThemesPage.tsx";
import {ErrorBoundary} from "./ui/ErrorBoundary.tsx";

/** A fresh install lands on the setup page until it has a connection, since nothing else works without one. */
const HomePage = () => {
    const db = useDb("connection");
    const {count} = db.findUnique(db.query.selectFrom("connection").select(eb => eb.fn.countAll<number>().as("count")));
    if (count === 0) {
        return <Redirect to="/setup" replace />;
    }
    return <CharactersPage />;
};

export const Application = () => (
    <ErrorBoundary>
        <Suspense fallback={<CircularProgress sx={{m: "auto"}} />}>
            <Router hook={useHashLocation}>
                <Switch>
                    <Route path="/" component={HomePage} />
                    <Route path="/setup" component={SetupPage} />
                    <Route path="/characters/new" component={CharacterEditPage} />
                    <Route path="/characters/:characterId" component={CharactersPage} />
                    <Route path="/characters/:characterId/edit" component={CharacterEditPage} />
                    <Route path="/characters/:characterId/lore" component={CharacterLorePage} />
                    <Route path="/characters/:characterId/new" component={NewConversationPage} />
                    <Route path="/conversations/:conversationId" component={ConversationPage} />
                    <Route path="/personas" component={PersonasPage} />
                    <Route path="/personas/new" component={PersonaEditPage} />
                    <Route path="/personas/:personaId/edit" component={PersonaEditPage} />
                    <Route path="/themes" component={ThemesPage} />
                    <Route path="/settings" component={SettingsPage} />
                    <Route>
                        <Redirect to="/" replace />
                    </Route>
                </Switch>
            </Router>
        </Suspense>
    </ErrorBoundary>
);
