import {Button, Typography} from "@mui/material";
import React from "react";
import {useTranslation} from "react-i18next";

import {useDb} from "../../db/useDb.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {PlusIcon} from "../../ui/icons/Icons.tsx";

import {ModelProfileCard} from "./ModelProfileCard.tsx";

/** The settings category for the defaults a conversation copies from the profile matching its model. */
export const ModelProfilesSection: React.FunctionComponent = () => {
    const db = useDb("modelProfile");
    const {t} = useTranslation();
    const profiles = db.findAll(db.query.selectFrom("modelProfile").selectAll().orderBy("createdAt"));

    const addProfile = () => {
        db.run(
            db.query
                .insertInto("modelProfile")
                .values({name: t("settings.profiles.newName"), pattern: "*", roleplayPrompt: ""})
        );
    };

    return (
        <>
            <PageHeader title={t("settings.profiles.title")} variant="h3">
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
                {profiles.map(profile => (
                    <ModelProfileCard key={profile.id} profile={profile} />
                ))}
            </ScrollArea>
        </>
    );
};
