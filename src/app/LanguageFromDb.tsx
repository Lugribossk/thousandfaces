import i18next from "i18next";
import React, {useEffect} from "react";

import {useDb} from "../db/useDb.ts";

/** Switches i18next to the language in the settings whenever it changes. Renders nothing. */
export const LanguageFromDb: React.FunctionComponent = () => {
    const db = useDb("setting");
    const {language} = db.findUnique(db.query.selectFrom("setting").select("language"));
    useEffect(() => {
        if (i18next.language !== language) {
            void i18next.changeLanguage(language);
        }
    }, [language]);
    return null;
};
