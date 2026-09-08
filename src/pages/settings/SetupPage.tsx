import {Stack, Typography} from "@mui/material";
import {useLocation} from "wouter";

import {useDb} from "../../db/DatabaseProvider.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";

import {ConnectionSetup} from "./ConnectionSetup.tsx";

/** The first thing a fresh install shows, since nothing works without a model to talk to. */
export const SetupPage = () => {
    const db = useDb("connection");
    const [, navigate] = useLocation();
    const {count} = db.findUnique(db.query.selectFrom("connection").select(eb => eb.fn.countAll<number>().as("count")));

    return (
        <Stack sx={{flexGrow: 1, minHeight: 0}}>
            {/* Nothing to go back to before the first connection exists. */}
            <PageHeader title="Connect to a model" backTo={count > 0 ? "/" : undefined} />
            <ScrollArea spacing={2} padding={2} sx={{maxWidth: 640, width: "100%", alignSelf: "center"}}>
                <Typography color="text.secondary">
                    The characters are played by a language model. Pick where yours runs; more connections can be added
                    in the settings later.
                </Typography>
                <ConnectionSetup onDone={() => navigate("/")} />
            </ScrollArea>
        </Stack>
    );
};
