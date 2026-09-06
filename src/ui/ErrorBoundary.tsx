import {Alert} from "@mui/material";
import React, {type ErrorInfo, type ReactNode} from "react";

import {getLogger} from "../app/logging.ts";

const log = getLogger("ui");

type Props = {
    children: ReactNode;
};

type State = {
    error: Error | null;
};

/** Shows a render error from anything below it as an Alert instead of taking down the app. Meant for the app root. */
export class ErrorBoundary extends React.Component<Props, State> {
    override state: State = {error: null};

    static getDerivedStateFromError(error: Error): State {
        return {error};
    }

    override componentDidCatch(error: Error, info: ErrorInfo) {
        log.error("Render error: {error}{componentStack}", {error, componentStack: info.componentStack ?? ""});
    }

    override render() {
        if (this.state.error) {
            return <Alert severity="error">{this.state.error.message}</Alert>;
        }
        return this.props.children;
    }
}
