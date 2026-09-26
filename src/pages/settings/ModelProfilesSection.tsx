import {Button, Typography} from "@mui/material";
import React, {Suspense} from "react";
import {useTranslation} from "react-i18next";

import {useDb} from "../../db/useDb.ts";
import {useActiveModel} from "../../llm/useActiveModel.ts";
import {matchModelProfile} from "../../prompt/modelProfiles.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {PlusIcon} from "../../ui/icons/Icons.tsx";

import {ModelProfileCard} from "./ModelProfileCard.tsx";

/** Which profile the active connection's model gets, since the card marked as in use may be far down the list. */
const ActiveProfileNote: React.FunctionComponent = () => {
    const db = useDb("modelProfile");
    const active = useActiveModel();
    const {t} = useTranslation();
    if (!active.modelNames) {
        return null;
    }
    const matched = matchModelProfile(db.findAll(db.query.selectFrom("modelProfile").selectAll()), active.modelNames);
    const values = {model: active.modelId, connection: active.connection.name};

    return (
        <Typography color="text.secondary" data-testid="active-profile-note">
            {matched && t("settings.profiles.activeNote", {...values, profile: matched.name})}
            {!matched && t("settings.profiles.noneActiveNote", values)}
        </Typography>
    );
};

/** The settings category for the defaults a conversation copies from the profile matching its model. */
export const ModelProfilesSection: React.FunctionComponent = () => {
    const db = useDb("modelProfile");
    const {t} = useTranslation();
    // Oldest first, so an added profile appears at the end and cards never move while being edited.
    const profiles = db.findAll(db.query.selectFrom("modelProfile").selectAll().orderBy("createdAt").orderBy("id"));

    const addProfile = () => {
        db.run(
            db.query
                .insertInto("modelProfile")
                .values({name: t("settings.profiles.newName"), pattern: "", roleplayPrompt: ""})
        );
    };

    return (
        <>
            <PageHeader title={t("settings.profiles.title")}>
                <Button
                    variant="outlined"
                    startIcon={<PlusIcon />}
                    onClick={addProfile}
                    data-testid="add-model-profile"
                >
                    {t("common.add")}
                </Button>
            </PageHeader>
            <ScrollArea spacing={2} padding={2} maxWidth="md" data-testid="model-profile-list">
                <Typography color="text.secondary">{t("settings.profiles.intro")}</Typography>
                <Suspense>
                    <ActiveProfileNote />
                </Suspense>
                {profiles.map(profile => (
                    <ModelProfileCard key={profile.id} profile={profile} />
                ))}
            </ScrollArea>
        </>
    );
};
