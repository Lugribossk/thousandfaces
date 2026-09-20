import {Button, Typography} from "@mui/material";
import React from "react";
import {useTranslation} from "react-i18next";

import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {ExternalLinkIcon} from "../../ui/icons/Icons.tsx";

export const AboutSection: React.FunctionComponent = () => {
    const {t} = useTranslation();
    // Only set in a packaged build, see main.ts.
    const version = window.appWindow.version;
    const appName = t("app.name");

    return (
        <>
            <PageHeader title={t("settings.about.title")} />
            <ScrollArea spacing={2} padding={3}>
                <Typography variant="h6">{version ? `${appName} v${version}` : appName}</Typography>
                <Typography color="text.secondary">{t("settings.about.license")}</Typography>
                <Typography color="text.secondary">{t("settings.about.sourceHint")}</Typography>
                <Button
                    variant="outlined"
                    startIcon={<ExternalLinkIcon />}
                    href="https://github.com/Lugribossk/thousandfaces"
                    sx={{alignSelf: "flex-start"}}
                    data-testid="project-page"
                >
                    {t("settings.about.github")}
                </Button>
            </ScrollArea>
        </>
    );
};
