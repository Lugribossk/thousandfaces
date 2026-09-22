import {DialogContent, MenuItem, Typography} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";

import {useDb} from "../../db/useDb.ts";
import type {ConnectionType} from "../../llm/connections.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {PlusIcon} from "../../ui/icons/Icons.tsx";

import {ConnectionCard} from "./ConnectionCard.tsx";
import {ConnectionSetup} from "./ConnectionSetup.tsx";

/**
 * The settings category listing the text models that write the replies and the voice models that read them aloud,
 * with one of each active.
 */
export const ConnectionsSection: React.FunctionComponent = () => {
    const db = useDb("connection", "setting");
    /** The type of connection being added, or undefined while the dialog is closed. */
    const [adding, setAdding] = useState<ConnectionType | undefined>(undefined);
    const {t} = useTranslation();

    const setting = db.findUnique(db.query.selectFrom("setting").selectAll());
    const connections = db.findAll(db.query.selectFrom("connection").selectAll().orderBy("createdAt"));
    const textConnections = connections.filter(connection => connection.type === "text");
    const voiceConnections = connections.filter(connection => connection.type === "tts");

    return (
        <>
            <PageHeader title={t("settings.connections.title")}>
                <DropdownButton
                    label={t("common.add")}
                    variant="outlined"
                    startIcon={<PlusIcon />}
                    align="end"
                    data-testid="add-connection"
                >
                    <MenuItem onClick={() => setAdding("text")} data-testid="add-text-connection">
                        {t("settings.connections.addText")}
                    </MenuItem>
                    <MenuItem onClick={() => setAdding("tts")} data-testid="add-voice-connection">
                        {t("settings.connections.addVoice")}
                    </MenuItem>
                </DropdownButton>
            </PageHeader>
            {adding && (
                <DialogWithClose
                    title={adding === "tts" ? t("settings.connections.addVoice") : t("settings.connections.addText")}
                    onClose={() => setAdding(undefined)}
                    disableBackdropClose
                    fullWidth
                    maxWidth="sm"
                    testId="add-connection-dialog"
                >
                    <DialogContent>
                        <ConnectionSetup type={adding} onDone={() => setAdding(undefined)} />
                    </DialogContent>
                </DialogWithClose>
            )}
            <ScrollArea spacing={2} padding={2} maxWidth="md" data-testid="connection-list">
                <Typography color="text.secondary">{t("settings.connections.intro")}</Typography>
                <Typography variant="h6">{t("settings.connections.textModels")}</Typography>
                {textConnections.map(connection => (
                    <ConnectionCard
                        key={connection.id}
                        connection={connection}
                        active={connection.id === setting.activeConnectionId}
                    />
                ))}
                <Typography variant="h6" sx={{pt: 2}}>
                    {t("settings.connections.voiceModels")}
                </Typography>
                {voiceConnections.length === 0 && (
                    <Typography color="text.secondary" data-testid="no-voice-connections">
                        {t("settings.connections.noVoiceModels")}
                    </Typography>
                )}
                {voiceConnections.map(connection => (
                    <ConnectionCard
                        key={connection.id}
                        connection={connection}
                        active={connection.id === setting.activeTtsConnectionId}
                    />
                ))}
            </ScrollArea>
        </>
    );
};
