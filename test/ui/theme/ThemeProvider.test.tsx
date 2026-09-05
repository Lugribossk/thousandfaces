// @vitest-environment jsdom
import {useTheme} from "@mui/material";
import {describe, expect, it, vi} from "vitest";

import {ThemeProvider, useColorScheme} from "../../../src/ui/theme/ThemeProvider.tsx";
import {render} from "../../support/utils.tsx";

/** Shows the current mode and asks for light when clicked. */
const ModeProbe = () => {
    const theme = useTheme();
    const {mode, setMode} = useColorScheme();

    return <button onClick={() => setMode("light")}>{`${mode} ${theme.palette.mode}`}</button>;
};

describe("ThemeProvider", () => {
    it("provides the theme for the given mode", () => {
        const view = render(
            <ThemeProvider mode="light">
                <ModeProbe />
            </ThemeProvider>
        );

        expect(view.getByText("light light")).toBeDefined();
    });

    it("reports mode switches to the owner without changing on its own", async () => {
        const onModeChange = vi.fn();
        const view = render(
            <ThemeProvider mode="dark" onModeChange={onModeChange}>
                <ModeProbe />
            </ThemeProvider>
        );

        await view.user.click(view.getByText("dark dark"));

        expect(onModeChange).toHaveBeenCalledWith("light");
        expect(view.getByText("dark dark")).toBeDefined();
    });
});
