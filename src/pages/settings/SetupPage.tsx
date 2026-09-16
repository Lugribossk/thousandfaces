import {MenuItem, Stack, Typography} from "@mui/material";
import {useTranslation} from "react-i18next";
import {useLocation} from "wouter";

import {languageName, languages} from "../../app/i18n.ts";
import {useDb} from "../../db/useDb.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {LanguagesIcon} from "../../ui/icons/Icons.tsx";

import {ConnectionSetup} from "./ConnectionSetup.tsx";

/** The first thing a fresh install shows, since nothing works without a model to talk to. */
export const SetupPage = () => {
    const db = useDb("connection", "setting");
    const [, navigate] = useLocation();
    const {i18n} = useTranslation();
    const {count} = db.findUnique(db.query.selectFrom("connection").select(eb => eb.fn.countAll<number>().as("count")));
    const firstRun = count === 0;

    return (
        <Stack sx={{flexGrow: 1, minHeight: 0}}>
            {/* Nothing to go back to before the first connection exists. */}
            <PageHeader
                title={firstRun ? "Welcome to Thousand Faces" : "Connect to a model"}
                backTo={firstRun ? undefined : "/"}
            >
                {firstRun && (
                    <DropdownButton
                        label={languageName(i18n.language)}
                        variant="outlined"
                        startIcon={<LanguagesIcon />}
                        align="end"
                        data-testid="setup-language"
                    >
                        {languages.map(code => (
                            <MenuItem
                                key={code}
                                selected={code === i18n.language}
                                onClick={() =>
                                    db.run(db.query.updateTable("setting").set({language: code}).where("id", "=", 1))
                                }
                            >
                                {languageName(code)}
                            </MenuItem>
                        ))}
                    </DropdownButton>
                )}
            </PageHeader>
            <ScrollArea spacing={2} padding={2} maxWidth="sm">
                {firstRun && (
                    <>
                        <Typography color="text.secondary">
                            In Thousand Faces you chat with characters that are written by an AI model. The app does not
                            come with a model of its own. It can use one that runs on your computer, or an online
                            service you have an API key for.
                        </Typography>
                        <Typography color="text.secondary">
                            Pick one below to get started. You can add more connections later in the settings.
                        </Typography>
                    </>
                )}
                {!firstRun && (
                    <Typography color="text.secondary">
                        Pick where the model runs. The new connection is added next to the existing ones.
                    </Typography>
                )}
                <ConnectionSetup onDone={() => navigate("/")} />
            </ScrollArea>
        </Stack>
    );
};
