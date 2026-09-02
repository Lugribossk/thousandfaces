import {Redirect, Route, Router, Switch} from "wouter";
import type {memoryLocation} from "wouter/memory-location";

import {GalleryPage} from "./GalleryPage";
import {Box} from "./ui/Box";
import {SuspenseBoundary} from "./ui/SuspenseBoundary.tsx";

export type AppLocation = Pick<ReturnType<typeof memoryLocation>, "hook" | "searchHook">;

export const Application = ({location}: {location: AppLocation}) => (
    <Box style={{width: "100%", height: "100%", bgcolor: "background.default"}}>
        <SuspenseBoundary>
            <Router hook={location.hook} searchHook={location.searchHook}>
                <Switch>
                    <Route path="/" component={GalleryPage} />
                    <Route>
                        <Redirect to="/" replace />
                    </Route>
                </Switch>
            </Router>
        </SuspenseBoundary>
    </Box>
);
