import {CircularProgress} from "@mui/material";
import {Suspense} from "react";
import {Redirect, Route, Router, Switch} from "wouter";
import {useHashLocation} from "wouter/use-hash-location";

import {useDb} from "./db/DatabaseProvider.ts";
import {CharacterLorePage} from "./pages/CharacterLorePage.tsx";
import {CharacterPage} from "./pages/CharacterPage.tsx";
import {CharactersPage} from "./pages/CharactersPage.tsx";
import {ConversationPage} from "./pages/ConversationPage.tsx";
import {NewConversationPage} from "./pages/NewConversationPage.tsx";
import {PersonaPage} from "./pages/PersonaPage.tsx";
import {PersonasPage} from "./pages/PersonasPage.tsx";
import {SettingsPage} from "./pages/SettingsPage.tsx";
import {SetupPage} from "./pages/SetupPage.tsx";
import {ThemesPage} from "./pages/ThemesPage.tsx";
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
                    <Route path="/characters/new" component={CharacterPage} />
                    <Route path="/characters/:characterId" component={CharactersPage} />
                    <Route path="/characters/:characterId/edit" component={CharacterPage} />
                    <Route path="/characters/:characterId/lore" component={CharacterLorePage} />
                    <Route path="/characters/:characterId/new" component={NewConversationPage} />
                    <Route path="/conversations/:conversationId" component={ConversationPage} />
                    <Route path="/personas" component={PersonasPage} />
                    <Route path="/personas/new" component={PersonaPage} />
                    <Route path="/personas/:personaId/edit" component={PersonaPage} />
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
