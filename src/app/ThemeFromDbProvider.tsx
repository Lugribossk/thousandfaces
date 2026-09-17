import React, {type ReactNode} from "react";

import {useDb} from "../db/useDb.ts";
import {ThemeProvider} from "../ui/theme/ThemeProvider.tsx";
import {builtinThemes} from "../ui/theme/themeDefinition.ts";

/** Find the selected user theme in the database and merge it with the Mui theme. */
export const ThemeFromDbProvider: React.FunctionComponent<{children: ReactNode}> = ({children}) => {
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
