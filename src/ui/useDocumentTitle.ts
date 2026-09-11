import {useEffect} from "react";

const appName = "Thousand Faces";

/** Puts the title in the window's title, and thereby the taskbar and Alt-Tab, for as long as the caller is mounted. */
export const useDocumentTitle = (title: string) => {
    useEffect(() => {
        document.title = title === appName ? appName : `${title} - ${appName}`;
        return () => {
            document.title = appName;
        };
    }, [title]);
};
