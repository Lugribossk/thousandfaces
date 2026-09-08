import {Alert, Button, Stack} from "@mui/material";

import {useActiveModel, useActiveModelStore} from "../../llm/ActiveModelProvider.ts";

/** Says so above the composer when the active connection cannot be used, e.g. llama.cpp is not running, before sending fails. */
export const ActiveModelBanner = () => {
    const activeModel = useActiveModelStore();
    const active = useActiveModel();
    if (!active.error) {
        return null;
    }
    return (
        <Alert
            severity="warning"
            square
            action={
                <Stack direction="row" spacing={1}>
                    <Button color="inherit" size="small" onClick={() => activeModel.forget()}>
                        Retry
                    </Button>
                    <Button color="inherit" size="small" href="/settings/connections">
                        Connections
                    </Button>
                </Stack>
            }
            data-testid="active-model-error"
        >
            {active.error}
        </Alert>
    );
};
