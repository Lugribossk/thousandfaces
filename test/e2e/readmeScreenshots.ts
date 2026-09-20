// Takes the screenshots the readme shows, against the showcase data, and writes them to assets/screenshots/:
//   npm run generate:screenshots
// Each one starts the app afresh in the theme it is meant to show.
import fs from "node:fs";
import path from "node:path";

import type {Page} from "playwright-core";

import {showcaseData, showcaseIds} from "../support/showcaseData.ts";

import {launchApp} from "./launchApp.ts";

const outputDir = path.resolve("assets", "screenshots");

type Shot = {
    file: string;
    route: string;
    theme: "Sepia" | "Umber";
    firstRun?: boolean;
    /** Clicks through to what the screenshot shows when the route alone does not get there. */
    prepare?: (page: Page) => Promise<void>;
    /** The test id to wait for before the screenshot. */
    waitFor: string;
    /** The test id of the scroll area to scroll all the way down, for what is worth showing below the fold. */
    scrollToBottom?: string;
};

const shots: Shot[] = [
    {file: "characters.jpg", route: "/characters", theme: "Sepia", waitFor: "character-list"},
    {
        file: "conversation.jpg",
        route: `/conversations/${showcaseIds.conversation}`,
        theme: "Umber",
        waitFor: "messages"
    },
    {file: "conversations.jpg", route: "/conversations", theme: "Sepia", waitFor: "conversation-list"},
    {
        file: "llamacpp-setup.jpg",
        route: "/setup",
        theme: "Umber",
        firstRun: true,
        prepare: async page => {
            await page.getByTestId("provider-guide").click();
            await page.getByTestId("model-tier").click();
            await page.getByRole("option", {name: "12 GB"}).click();
            // Mui returns the focus to the select, whose highlight would otherwise stay in the picture.
            await page.getByTestId("serve-command").click();
        },
        waitFor: "serve-command",
        scrollToBottom: "setup-content"
    }
];

fs.mkdirSync(outputDir, {recursive: true});
for (const shot of shots) {
    const {page, close} = await launchApp({
        route: shot.route,
        seed: showcaseData({theme: shot.theme, firstRun: shot.firstRun})
    });
    await shot.prepare?.(page);
    await page.getByTestId(shot.waitFor).waitFor();
    // The serif themes' fonts are bundled but still load asynchronously.
    await page.evaluate(() => document.fonts.ready);
    if (shot.scrollToBottom) {
        // After the fonts, since their metrics decide how tall the content ends up.
        await page.getByTestId(shot.scrollToBottom).evaluate(area => area.scrollTo({top: area.scrollHeight}));
    }
    const file = path.join(outputDir, shot.file);
    // JPEG keeps the portraits from making the files several times larger, at a quality where the text stays crisp.
    await page.screenshot({path: file, type: "jpeg", quality: 90, animations: "disabled"});
    await close();
    console.log(`Wrote ${file}`);
}
