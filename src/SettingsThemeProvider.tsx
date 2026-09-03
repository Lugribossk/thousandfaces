import type {ReactNode} from "react";

import {useDb} from "./db/DatabaseProvider.ts";
import {ThemeProvider} from "./ui/theme/ThemeProvider.tsx";

/** Themes the app from the color scheme setting, so the choice persists and any useColorScheme() switch writes it. */
export const SettingsThemeProvider = ({children}: {children: ReactNode}) => {
    const db = useDb("setting");
    const {colorScheme} = db.findUnique(db.query.selectFrom("setting").select("colorScheme"));

    return (
        <ThemeProvider
            mode={colorScheme}
            onModeChange={mode => db.run(db.query.updateTable("setting").set({colorScheme: mode}).where("id", "=", 1))}
        >
            {children}
        </ThemeProvider>
    );
};
