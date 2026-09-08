import {Button, Typography} from "@mui/material";

import {useDb} from "../../db/DatabaseProvider.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {PlusIcon} from "../../ui/icons/Icons.tsx";

import {ModelProfileCard} from "./ModelProfileCard.tsx";

/** The settings category for the defaults a conversation copies from the profile matching its model. */
export const ModelProfilesSection = () => {
    const db = useDb("modelProfile");
    const profiles = db.findAll(db.query.selectFrom("modelProfile").selectAll().orderBy("createdAt"));

    const addProfile = () => {
        db.run(db.query.insertInto("modelProfile").values({name: "New profile", pattern: "*", roleplayPrompt: ""}));
    };

    return (
        <>
            <PageHeader title="Model profiles" variant="h3">
                <Button
                    variant="outlined"
                    startIcon={<PlusIcon />}
                    onClick={addProfile}
                    data-testid="add-model-profile"
                >
                    Add
                </Button>
            </PageHeader>
            <ScrollArea spacing={2} padding={2} data-testid="model-profile-list">
                <Typography color="text.secondary" sx={{maxWidth: 720}}>
                    Default prompts and sampling for a model family, matched on the model id when a conversation starts.
                </Typography>
                {profiles.map(profile => (
                    <ModelProfileCard key={profile.id} profile={profile} />
                ))}
            </ScrollArea>
        </>
    );
};
