import {Alert, Button} from "@mui/material";
import React, {type ErrorInfo, type ReactNode} from "react";
import {useTranslation} from "react-i18next";

import {getLogger} from "../app/logging.ts";

const log = getLogger("ui");

type Props = {
    children: ReactNode;
};

type State = {
    error: Error | null;
};

/** The alert with a way out: the start page is the one route that renders whatever state the database is in. */
const ErrorAlert: React.FunctionComponent<{error: Error; onLeave: () => void}> = ({error, onLeave}) => {
    const {t} = useTranslation();
    return (
        <Alert
            severity="error"
            action={
                <Button color="inherit" size="small" onClick={onLeave} data-testid="error-boundary-leave">
                    {t("common.backToStart")}
                </Button>
            }
            data-testid="error-boundary"
        >
            {error.message}
        </Alert>
    );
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

    // The boundary sits above the router, so the hash is set directly; clearing the error re-renders the routes.
    private leave = () => {
        window.location.hash = "#/";
        this.setState({error: null});
    };

    override render() {
        if (this.state.error) {
            return <ErrorAlert error={this.state.error} onLeave={this.leave} />;
        }
        return this.props.children;
    }
}
