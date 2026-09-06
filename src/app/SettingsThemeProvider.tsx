import type {ReactNode} from "react";

import {useDb} from "../db/DatabaseProvider.ts";
import {ThemeProvider} from "../ui/theme/ThemeProvider.tsx";
import {builtinThemes} from "../ui/theme/themeDefinition.ts";

/** Themes the app from the theme setting, falling back to the oldest theme when the chosen one is gone. */
export const SettingsThemeProvider = ({children}: {children: ReactNode}) => {
    const db = useDb("setting", "theme");
    const {themeId} = db.findUnique(db.query.selectFrom("setting").select("themeId"));
    const theme =
        (themeId === null
            ? undefined
            : db.findOne(db.query.selectFrom("theme").select("definition").where("id", "=", themeId))) ??
        db.findOne(db.query.selectFrom("theme").select("definition").orderBy("createdAt").limit(1));

    // Only an empty theme table, which the migration never leaves behind, ends up on the shipped default.
    return <ThemeProvider definition={theme?.definition ?? builtinThemes[0]!}>{children}</ThemeProvider>;
};
