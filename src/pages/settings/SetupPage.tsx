import {Button, MenuItem, Stack, Typography} from "@mui/material";
import React from "react";
import {useTranslation} from "react-i18next";
import {useLocation} from "wouter";

import {languageName, languages} from "../../app/i18n.ts";
import {useDb} from "../../db/useDb.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {LanguagesIcon} from "../../ui/icons/Icons.tsx";

import {ConnectionSetup} from "./ConnectionSetup.tsx";
import {providerName} from "./providerName.ts";

/** The first thing a fresh install shows, since nothing works without a model to talk to. */
export const SetupPage: React.FunctionComponent = () => {
    const db = useDb("connection", "setting");
    const [, navigate] = useLocation();
    const {t, i18n} = useTranslation();
    const {count} = db.findUnique(
        db.query
            .selectFrom("connection")
            .select(eb => eb.fn.countAll<number>().as("count"))
            .where("type", "=", "text")
    );
    const firstRun = count === 0;

    /** Gets the user into the app without a model by adding the canned reply connection, which needs no settings. */
    const skip = () => {
        const id = crypto.randomUUID();
        using tx = db.transaction();
        db.run(
            db.query.insertInto("connection").values({
                id,
                name: providerName("faux", t),
                provider: "faux",
                baseUrl: null,
                model: null,
                apiKey: null,
                thinking: 1,
                vision: 0
            })
        );
        db.run(db.query.updateTable("setting").set({activeConnectionId: id}).where("id", "=", 1));
        tx.commit();
        navigate("/");
    };

    return (
        <Stack sx={{flexGrow: 1, minHeight: 0}}>
            {/* Nothing to go back to before the first connection exists. */}
            <PageHeader
                title={firstRun ? t("setup.welcome", {appName: t("app.name")}) : t("setup.connectTitle")}
                backTo={firstRun ? undefined : "/"}
                variant="h2"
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
            <ScrollArea spacing={2} padding={2} maxWidth="sm" data-testid="setup-content">
                {firstRun && (
                    <>
                        <Typography color="text.secondary">{t("setup.intro", {appName: t("app.name")})}</Typography>
                        <Typography color="text.secondary">{t("setup.pickOne")}</Typography>
                    </>
                )}
                {!firstRun && <Typography color="text.secondary">{t("setup.addAnother")}</Typography>}
                <ConnectionSetup type="text" onDone={() => navigate("/")} />
            </ScrollArea>
            {firstRun && (
                <Button
                    variant="outlined"
                    onClick={skip}
                    sx={{position: "fixed", bottom: 16, right: 32, bgcolor: "background.default"}}
                    data-testid="setup-skip"
                >
                    {t("setup.skip")}
                </Button>
            )}
        </Stack>
    );
};
