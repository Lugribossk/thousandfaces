import {Redirect, Route, Router, Switch} from "wouter";
import type {memoryLocation} from "wouter/memory-location";

import {GalleryPage} from "./GalleryPage";

export type AppLocation = Pick<ReturnType<typeof memoryLocation>, "hook" | "searchHook">;

export const Application = ({location}: {location: AppLocation}) => (
    <Router hook={location.hook} searchHook={location.searchHook}>
        <Switch>
            <Route path="/" component={GalleryPage} />
            <Route>
                <Redirect to="/" replace />
            </Route>
        </Switch>
    </Router>
);
