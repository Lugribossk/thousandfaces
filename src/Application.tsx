import {Suspense} from "react";
import {Redirect, Route, Router, Switch} from "wouter";
import type {memoryLocation} from "wouter/memory-location";

import {CharacterPage} from "./pages/CharacterPage.tsx";
import {CharactersPage} from "./pages/CharactersPage.tsx";
import {ConversationPage} from "./pages/ConversationPage.tsx";
import {GalleryPage} from "./pages/GalleryPage.tsx";
import {NewConversationPage} from "./pages/NewConversationPage.tsx";
import {SettingsPage} from "./pages/SettingsPage.tsx";
import {Box} from "./ui/Box";
import {ErrorBoundary} from "./ui/ErrorBoundary.tsx";
import {LoadingIndicator} from "./ui/LoadingIndicator.tsx";

export const Application = ({location}: {location: ReturnType<typeof memoryLocation>}) => (
    // Nothing is selectable unless it opts in with userSelect "text", so a drag over chrome never selects labels.
    <Box style={{width: "100%", height: "100%", bgcolor: "background.default", userSelect: "none"}}>
        <ErrorBoundary>
            <Suspense fallback={<LoadingIndicator />}>
                <Router hook={location.hook} searchHook={location.searchHook}>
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
    </Box>
);
