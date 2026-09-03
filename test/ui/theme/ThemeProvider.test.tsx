import {describe, expect, it, vi} from "vitest";

import {ThemeProvider, useColorScheme, useTheme} from "../../../src/ui/theme/ThemeProvider.tsx";
import {render} from "../../utils.tsx";

/** Shows the current mode and asks for light when clicked. */
const ModeProbe = () => {
    const theme = useTheme();
    const {mode, setMode} = useColorScheme();

    return (
        <div testId="probe" onClick={() => setMode("light")}>
            <text>{`${mode} ${theme.palette.mode}`}</text>
        </div>
    );
};

describe("ThemeProvider", () => {
    it("provides the theme for the given mode", async () => {
        const {renderer} = await render(
            <ThemeProvider mode="light">
                <ModeProbe />
            </ThemeProvider>
        );

        expect(renderer.findByText("light light")).toBeDefined();
    });

    it("reports mode switches to the owner without changing on its own", async () => {
        const onModeChange = vi.fn();
        const {app, renderer} = await render(
            <ThemeProvider mode="dark" onModeChange={onModeChange}>
                <ModeProbe />
            </ThemeProvider>
        );

        await app.getByTestId("probe").click();

        expect(onModeChange).toHaveBeenCalledWith("light");
        expect(renderer.findByText("dark dark")).toBeDefined();
    });
});
