import {useEffect} from "react";
import {useTranslation} from "react-i18next";

/** Puts the title in the window's title, and thereby the taskbar and Alt-Tab, for as long as the caller is mounted. */
export const useDocumentTitle = (title: string) => {
    const {t} = useTranslation();
    useEffect(() => {
        const appName = t("app.name");
        document.title = title === appName ? appName : t("app.windowTitle", {title, appName});
        return () => {
            document.title = appName;
        };
    }, [title, t]);
};
