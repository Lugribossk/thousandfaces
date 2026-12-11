import {Alert, Button, Stack} from "@mui/material";
import React from "react";
import {useTranslation} from "react-i18next";

import {isStarting} from "../../llm/ManagedServerStore.ts";
import {useActiveModel, useActiveModelStore} from "../../llm/useActiveModel.ts";
import {useManagedServer} from "../../llm/useManagedServer.ts";

/** Says so above the composer when the active connection cannot be used, e.g. llama.cpp is not running, before sending fails. */
export const ActiveModelBanner: React.FunctionComponent = () => {
    const activeModel = useActiveModelStore();
    const active = useActiveModel();
    const managedServer = useManagedServer();
    const {t} = useTranslation();
    if (!active.error) {
        return null;
    }
    // The server the app runs is not up yet, which is expected for a while rather than a problem.
    if (active.connection?.managed && isStarting(managedServer)) {
        return (
            <Alert severity="info" square data-testid="active-model-starting">
                {t("conversation.activeModel.starting")}
            </Alert>
        );
    }
    return (
        <Alert
            severity="warning"
            square
            action={
                <Stack direction="row" spacing={1}>
                    <Button color="inherit" size="small" onClick={() => activeModel.forget()}>
                        {t("conversation.activeModel.retry")}
                    </Button>
                    <Button color="inherit" size="small" href="/settings/connections">
                        {t("conversation.activeModel.connections")}
                    </Button>
                </Stack>
            }
            data-testid="active-model-error"
        >
            {active.error}
        </Alert>
    );
};
