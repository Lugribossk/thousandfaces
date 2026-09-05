import {CircularProgress} from "@mui/material";
import {Suspense} from "react";
import {Redirect, Route, Router, Switch} from "wouter";
import {useHashLocation} from "wouter/use-hash-location";

import {CharacterPage} from "./pages/CharacterPage.tsx";
import {CharactersPage} from "./pages/CharactersPage.tsx";
import {ConversationPage} from "./pages/ConversationPage.tsx";
import {GalleryPage} from "./pages/GalleryPage.tsx";
import {NewConversationPage} from "./pages/NewConversationPage.tsx";
import {SettingsPage} from "./pages/SettingsPage.tsx";
import {ErrorBoundary} from "./ui/ErrorBoundary.tsx";

export const Application = () => (
    <ErrorBoundary>
        <Suspense fallback={<CircularProgress sx={{m: "auto"}} />}>
            <Router hook={useHashLocation}>
                <Switch>
                    <Route path="/" component={CharactersPage} />
                    <Route path="/characters/new" component={CharacterPage} />
                    <Route path="/characters/:characterId" component={CharactersPage} />
                    <Route path="/characters/:characterId/edit" component={CharacterPage} />
                    <Route path="/characters/:characterId/new" component={NewConversationPage} />
                    <Route path="/conversations/:conversationId" component={ConversationPage} />
                    <Route path="/gallery" component={GalleryPage} />
                    <Route path="/settings" component={SettingsPage} />
                    <Route>
                        <Redirect to="/" replace />
                    </Route>
                </Switch>
            </Router>
        </Suspense>
    </ErrorBoundary>
);
