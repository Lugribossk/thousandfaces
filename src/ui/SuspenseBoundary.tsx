import React, {type ErrorInfo, type ReactNode} from "react";

import {getLogger} from "../logging.ts";

import {Alert} from "./Alert.tsx";
import {LoadingIndicator} from "./LoadingIndicator.tsx";

const log = getLogger("ui");

type Props = {
    children: ReactNode;
    fallback?: ReactNode;
};

type State = {
    error: Error | null;
};

export class SuspenseBoundary extends React.Component<Props, State> {
    override state: State = {error: null};

    static getDerivedStateFromError(error: Error): State {
        return {error};
    }

    override componentDidCatch(error: Error, info: ErrorInfo) {
        log.error("Render error: {error}{componentStack}", {error, componentStack: info.componentStack ?? ""});
    }

    override render() {
        const {fallback = <LoadingIndicator />, children} = this.props;
        if (this.state.error) {
            return <Alert severity="error">{this.state.error.message}</Alert>;
        }
        return <React.Suspense fallback={fallback}>{children}</React.Suspense>;
    }
}
