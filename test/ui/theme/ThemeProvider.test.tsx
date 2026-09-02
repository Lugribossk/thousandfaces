import {describe, expect, it, vi} from "vitest";

import {ThemeProvider, useColorScheme, useTheme} from "../../../src/ui/theme/ThemeProvider.tsx";
import {render} from "../../utils.tsx";

/** Shows the current mode and switches to light when clicked. */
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
    it("defaults to dark and switches theme through useColorScheme", async () => {
        const {app, renderer} = await render(
            <ThemeProvider>
                <ModeProbe />
            </ThemeProvider>
        );

        expect(renderer.findByText("dark dark")).toBeDefined();

        await app.getByTestId("probe").click();

        expect(renderer.findByText("light light")).toBeDefined();
    });

    it("leaves a controlled mode to the owner", async () => {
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
