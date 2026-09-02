import {Redirect, Route, Router, Switch} from "wouter";
import type {memoryLocation} from "wouter/memory-location";

import {CharactersPage} from "./pages/CharactersPage.tsx";
import {ConversationPage} from "./pages/ConversationPage.tsx";
import {GalleryPage} from "./pages/GalleryPage.tsx";
import {Box} from "./ui/Box";
import {SuspenseBoundary} from "./ui/SuspenseBoundary.tsx";

export type AppLocation = Pick<ReturnType<typeof memoryLocation>, "hook" | "searchHook">;

export const Application = ({location}: {location: AppLocation}) => (
    <Box style={{width: "100%", height: "100%", bgcolor: "background.default"}}>
        <SuspenseBoundary>
            <Router hook={location.hook} searchHook={location.searchHook}>
                <Switch>
                    <Route path="/" component={CharactersPage} />
                    <Route path="/characters/:characterId" component={CharactersPage} />
                    <Route path="/conversations/:conversationId" component={ConversationPage} />
                    <Route path="/gallery" component={GalleryPage} />
                    <Route>
                        <Redirect to="/" replace />
                    </Route>
                </Switch>
            </Router>
        </SuspenseBoundary>
    </Box>
);
