// @vitest-environment jsdom
import {useTheme} from "@mui/material";
import {describe, expect, it} from "vitest";

import {ThemeProvider} from "../../../src/ui/theme/ThemeProvider.tsx";
import {builtinThemes} from "../../../src/ui/theme/themeDefinition.ts";
import {render} from "../../support/utils.tsx";

/** Shows the mode, primary color and font of the theme in effect. */
const ThemeProbe = () => {
    const theme = useTheme();
    return <span>{`${theme.palette.mode} ${theme.palette.primary.main} ${theme.typography.fontFamily}`}</span>;
};

describe("ThemeProvider", () => {
    it("builds the theme from the definition", () => {
        const light = builtinThemes[1]!;
        const view = render(
            <ThemeProvider definition={{...light, typography: {fontFamily: "serif"}}}>
                <ThemeProbe />
            </ThemeProvider>
        );

        expect(view.getByText(`light ${light.palette.primary.main} serif`)).toBeDefined();
    });
});
