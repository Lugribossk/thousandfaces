import {Button, DialogContent, Typography} from "@mui/material";
import {useState} from "react";

import {useDb} from "../../db/useDb.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {PlusIcon} from "../../ui/icons/Icons.tsx";

import {ConnectionCard} from "./ConnectionCard.tsx";
import {ConnectionSetup} from "./ConnectionSetup.tsx";

/** The settings category listing the LLM providers to talk to, one of which is the active one. */
export const ConnectionsSection = () => {
    const db = useDb("connection", "setting");
    const [addingConnection, setAddingConnection] = useState(false);

    const setting = db.findUnique(db.query.selectFrom("setting").selectAll());
    const connections = db.findAll(db.query.selectFrom("connection").selectAll().orderBy("createdAt"));

    return (
        <>
            <PageHeader title="Connections" variant="h3">
                <Button
                    variant="outlined"
                    startIcon={<PlusIcon />}
                    onClick={() => setAddingConnection(true)}
                    data-testid="add-connection"
                >
                    Add
                </Button>
            </PageHeader>
            {addingConnection && (
                <DialogWithClose
                    title="Add connection"
                    onClose={() => setAddingConnection(false)}
                    disableBackdropClose
                    fullWidth
                    maxWidth="sm"
                    testId="add-connection-dialog"
                >
                    <DialogContent>
                        <ConnectionSetup onDone={() => setAddingConnection(false)} />
                    </DialogContent>
                </DialogWithClose>
            )}
            <ScrollArea spacing={2} padding={2} data-testid="connection-list">
                <Typography color="text.secondary" sx={{maxWidth: 720}}>
                    Connections to an LLM that will generate responses for characters. Can be either one that runs
                    locally or one that is hosted by a commercial service.
                </Typography>
                {connections.map(connection => (
                    <ConnectionCard
                        key={connection.id}
                        connection={connection}
                        active={connection.id === setting.activeConnectionId}
                    />
                ))}
            </ScrollArea>
        </>
    );
};
