import {afterEach, describe, expect, it} from "vitest";

import {launchApp, type LaunchedApp} from "./launchApp.ts";

/** The app running in Electron against a seeded database, so what the unit tests cannot cover is exercised once. */
describe("app", () => {
    let launched: LaunchedApp;

    afterEach(async () => {
        await launched.close();
    });

    it("starts and navigates between pages", async () => {
        launched = await launchApp();
        const {page} = launched;

        await page.getByTestId("character-list").getByText("Perseus").click();
        // Locators wait for the element to appear, and fail the test when it does not.
        await page.getByTestId("conversation-list").getByText("Conversation 1").click();
        await page.getByTestId("messages").getByTestId("message-user").first().waitFor();
        expect(await page.getByTestId("messages").getByTestId("message-assistant").count()).toBeGreaterThan(0);

        await page.getByTestId("back").click();
        await page.getByTestId("new-conversation").waitFor();
    });

    it("lists and searches conversations across characters", async () => {
        launched = await launchApp();
        const {page} = launched;

        await page.getByTestId("library-conversations").click();
        const list = page.getByTestId("conversation-list");
        await list.getByText("Into the labyrinth").waitFor();
        expect(await list.getByText("Conversation 1").count()).toBe(1);

        await page.getByTestId("conversation-search").fill("red thread");
        await list.getByText("Conversation 1").waitFor({state: "detached"});
        expect(await list.getByTestId("conversation-preview").count()).toBe(1);
        expect(await list.getByTestId("conversation-preview").textContent()).toContain("red thread");

        // Opened from here, a conversation leads back here rather than to its character, with the search kept.
        await list.getByText("Into the labyrinth").click();
        await page.getByTestId("messages").waitFor();
        await page.getByTestId("back").click();
        await page.getByTestId("conversation-search").waitFor();
        expect(await page.getByTestId("conversation-search").inputValue()).toBe("red thread");
        expect(await list.getByTestId("conversation-preview").count()).toBe(1);
    });
});
