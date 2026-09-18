import {MenuItem, Typography} from "@mui/material";
import React from "react";
import {useTranslation} from "react-i18next";

import {languageName, languages} from "../../app/i18n.ts";
import {useDb} from "../../db/useDb.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {Select} from "../../ui/form/Select.tsx";

export const LanguageSection: React.FunctionComponent = () => {
    const db = useDb("setting");
    // The language in effect, which follows the setting through LanguageFromDb.
    const {t, i18n} = useTranslation();

    return (
        <>
            <PageHeader title={t("settings.language.title")} variant="h3" />
            <ScrollArea spacing={2} padding={3}>
                <Typography color="text.secondary">{t("settings.language.intro")}</Typography>
                <Select
                    label={t("settings.language.title")}
                    value={i18n.language}
                    onChange={code => db.run(db.query.updateTable("setting").set({language: code}).where("id", "=", 1))}
                    sx={{minWidth: 200, alignSelf: "flex-start"}}
                    testId="language"
                >
                    {languages.map(code => (
                        <MenuItem key={code} value={code}>
                            {languageName(code)}
                        </MenuItem>
                    ))}
                    {import.meta.env.DEV && <MenuItem value="cimode">{t("settings.language.keys")}</MenuItem>}
                </Select>
            </ScrollArea>
        </>
    );
};
