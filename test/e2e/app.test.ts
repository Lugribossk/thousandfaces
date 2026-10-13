import fs from "node:fs";
import http from "node:http";
import type {AddressInfo} from "node:net";
import path from "node:path";
import {DatabaseSync} from "node:sqlite";

import {afterAll, afterEach, beforeAll, describe, expect, it} from "vitest";

import type {Database} from "../../src/db/Database.ts";
import {testData} from "../support/testData.ts";

import {launchApp, type LaunchedApp, packagedLogFile} from "./launchApp.ts";

/**
 * A provider that knows nothing about CORS: no Access-Control headers, and a preflight gets a 404 like any other. Except
 * on one route, where it grants an origin that is not ours, as a server set up for a browser on localhost would.
 */
const startBareServer = (): Promise<{url: string; requests: string[]; close: () => Promise<void>}> =>
    new Promise(resolve => {
        const requests: string[] = [];
        const server = http.createServer((request, response) => {
            requests.push(`${request.method} ${request.url}`);
            if (request.method === "POST" && request.url === "/v1/chat/completions") {
                response.setHeader("Content-Type", "application/json");
                response.end(JSON.stringify({choices: [{message: {content: "Hello"}}]}));
                return;
            }
            if (request.method === "GET" && request.url === "/v1/models") {
                response.setHeader("Content-Type", "application/json");
                response.setHeader("Access-Control-Allow-Origin", "http://localhost:3000");
                response.end(JSON.stringify({data: [{id: "local-model"}]}));
                return;
            }
            response.statusCode = 404;
            response.end();
        });
        server.listen(0, "127.0.0.1", () => {
            const {port} = server.address() as AddressInfo;
            resolve({
                url: `http://127.0.0.1:${port}`,
                requests,
                close: () => new Promise(done => server.close(() => done()))
            });
        });
    });

/**
 * The packaged app running in Electron against a seeded database, so what the unit tests cannot cover is exercised
 * once. Packaged rather than from the sources since that is what ships, and the asar and the app: scheme the renderer
 * is served on only exist there.
 */
describe("app", () => {
    let launched: LaunchedApp | undefined;
    let server: Awaited<ReturnType<typeof startBareServer>>;

    beforeAll(async () => {
        server = await startBareServer();
    });

    afterEach(async () => {
        // Unset when the launch failed, which closes the app itself.
        await launched?.close();
        launched = undefined;
    });

    afterAll(async () => {
        await server.close();
    });

    it("starts and navigates between pages", async () => {
        launched = await launchApp({packaged: true});
        const {page} = launched;

        await page.getByTestId("character-list").getByText("Perseus").click();
        // Locators wait for the element to appear, and fail the test when it does not.
        await page.getByTestId("conversation-list").getByText("Conversation 1").click();
        await page.getByTestId("messages").getByTestId("message-user").first().waitFor();
        expect(await page.getByTestId("messages").getByTestId("message-assistant").count()).toBeGreaterThan(0);

        await page.getByTestId("back").click();
        await page.getByTestId("new-conversation").waitFor();
    });

    it("reads a message aloud through the real audio player and stops when told", async () => {
        launched = await launchApp({packaged: true, route: "/conversations/{conversation}"});
        const {page} = launched;

        // The long reply with actions and speech, read as tones by the seeded faux voice connection.
        const button = page.getByTestId("speak-message").nth(1);
        await button.waitFor();
        const seededErrors = await page.getByTestId("message-error").count();
        await button.click();
        await expect.poll(() => button.getAttribute("title")).toBe("Stop reading");
        await page.waitForTimeout(500);
        // A reading that fails shows its reason in place of the stop title, so still stopping means it plays.
        expect(await button.getAttribute("title")).toBe("Stop reading");

        await button.click();
        await expect.poll(() => button.getAttribute("title")).toBe("Read aloud");
        expect(await page.getByTestId("message-error").count()).toBe(seededErrors);
    });

    it("lists and searches conversations across characters", async () => {
        launched = await launchApp({packaged: true});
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

    it("survives a reload and stays on its own page when sent elsewhere", async () => {
        launched = await launchApp({packaged: true});
        const {page} = launched;

        await page.reload();
        await page.getByTestId("character-list").getByText("Perseus").waitFor();

        await page.evaluate(() => {
            window.location.href = "https://example.com/";
        });
        await page.waitForTimeout(1000);
        // Checked from inside the page: Playwright's locators keep waiting for the cancelled navigation to finish.
        expect(
            await page.evaluate(() => ({
                href: window.location.href,
                list: document.querySelectorAll('[data-testid="character-list"]').length
            }))
        ).toEqual({href: "app://renderer/#/", list: 1});
    });

    it("closes the database when it quits, so the data folder holds only the database file", async () => {
        launched = await launchApp({packaged: true});
        const {page, dbFile} = launched;
        await page.getByTestId("character-list").getByText("Perseus").waitFor();
        expect(fs.existsSync(`${dbFile}-wal`)).toBe(true);

        await launched.close();
        launched = undefined;

        expect(fs.existsSync(`${dbFile}-wal`)).toBe(false);
        expect(fs.existsSync(`${dbFile}-shm`)).toBe(false);
    });

    it("backs up the database through main, where the user picks and before an update", async () => {
        launched = await launchApp({packaged: true, route: "/settings/data"});
        const {app, page, dbFile} = launched;
        const started = Date.now();
        const picked = path.join(path.dirname(dbFile), `picked-${started}.sqlite`);
        await app.evaluate(({dialog}, filePath) => {
            dialog.showSaveDialog = () => Promise.resolve({canceled: false, filePath});
        }, picked);

        await page.getByTestId("backup").click();
        await page.getByTestId("backup-done").waitFor();
        await page.evaluate(() => window.files.backUpDatabaseBeforeUpdate());

        const characters = (file: string) => {
            const copy = new DatabaseSync(file, {readOnly: true});
            try {
                return copy.prepare("SELECT count(*) AS count FROM character").get()!.count as number;
            } finally {
                copy.close();
            }
        };
        expect(characters(picked)).toBeGreaterThan(0);
        // Other runs leave theirs in the same folder too.
        const backupsDir = path.join(path.dirname(dbFile), "backups");
        const newest = fs
            .readdirSync(backupsDir)
            .map(name => path.join(backupsDir, name))
            .filter(file => fs.statSync(file).mtimeMs >= started);
        expect(newest).toHaveLength(1);
        expect(characters(newest[0]!)).toBeGreaterThan(0);
    });

    it("follows the log level setting for everything it writes to the log file", async () => {
        const printMarker = async (seed: (db: Database) => void): Promise<string> => {
            launched = await launchApp({packaged: true, seed});
            const marker = `Printed outside of logtape ${Math.random()}`;
            await launched.page.getByTestId("character-list").waitFor();
            await launched.page.evaluate(text => console.error(text), marker);
            await launched.close();
            launched = undefined;
            return marker;
        };

        const whenOff = await printMarker(db => {
            testData(db);
            db.run(db.query.updateTable("setting").set({logLevel: "off"}));
        });
        // Printed as an error, which every level but off writes.
        const whenOn = await printMarker(testData);

        expect(fs.readFileSync(packagedLogFile, "utf8")).not.toContain(whenOff);
        expect(fs.readFileSync(packagedLogFile, "utf8")).toContain(whenOn);
    });

    it("explains that a database from a newer version needs that version", async () => {
        launched = await launchApp({
            packaged: true,
            seed: db =>
                db.sqlite.execute("INSERT INTO kysely_migration (name, timestamp) VALUES (?, ?)", [
                    "29990101-future",
                    new Date().toISOString()
                ])
        });
        const {page} = launched;

        await page.getByTestId("startup-error").getByText("saved by a newer version").waitFor();
        expect(await page.getByTestId("startup-error-detail").count()).toBe(0);
        expect(await page.getByTestId("open-data-folder").count()).toBe(1);
    });

    it("shows a stale route as an error with a way back to the start page", async () => {
        launched = await launchApp({packaged: true, route: "/characters/does-not-exist"});
        const {page} = launched;

        await page.getByTestId("error-boundary").waitFor();
        await page.getByTestId("error-boundary-leave").click();
        await page.getByTestId("character-list").getByText("Perseus").waitFor();
        expect(page.url()).toBe("app://renderer/#/");
    });

    // Linux only has a key store when a keyring is running, which CI runners lack, and the app stores secrets as they
    // are without one, see secretHandlers.ts.
    it.skipIf(process.platform === "linux")("encrypts a secret through the OS key store", async () => {
        launched = await launchApp({packaged: true});
        const {page} = launched;

        const result = await page.evaluate(async () => {
            const ciphertext = await window.secrets.encrypt("sk-abcdef");
            return {
                ciphertext,
                looksLikeThePlaintext: ciphertext?.includes("sk-abcdef") ?? false,
                roundTrip: ciphertext === undefined ? undefined : await window.secrets.decrypt(ciphertext),
                fromElsewhere: await window.secrets.decrypt("bm90IG1pbmU=")
            };
        });

        expect(result.ciphertext).toBeDefined();
        expect(result.looksLikeThePlaintext).toBe(false);
        expect(result.roundTrip).toBe("sk-abcdef");
        // What a database copied from another user or machine gives, which must be a value rather than a crash.
        expect(result.fromElsewhere).toBeUndefined();
    });

    it("refuses to turn a string into HTML in the page", async () => {
        launched = await launchApp({packaged: true});
        const {page} = launched;

        const attempts = await page.evaluate(() => {
            const attempt = (action: () => void): string => {
                try {
                    action();
                    return "allowed";
                } catch (error) {
                    return `${(error as Error).constructor.name}: ${(error as Error).message}`;
                }
            };
            return {
                innerHtml: attempt(() => {
                    document.createElement("div").innerHTML = "<img src=x onerror=alert(1)>";
                }),
                // A policy would hand raw strings back to the sink, so creating one has to be refused as well.
                policy: attempt(() => {
                    // Not in the DOM types yet.
                    const {trustedTypes} = window as unknown as {
                        trustedTypes: {createPolicy: (name: string, rules: object) => unknown};
                    };
                    trustedTypes.createPolicy("default", {createHTML: (html: string) => html});
                })
            };
        });

        expect(attempts.innerHtml).toContain("TrustedHTML");
        expect(attempts.policy).toContain("disallowed");
    });

    it("lets the renderer reach a provider that sends no CORS headers", async () => {
        launched = await launchApp({packaged: true});
        const {page} = launched;
        expect(await page.evaluate(() => window.location.origin)).toBe("app://renderer");

        // What a chat completion looks like: a JSON body and a bearer token, which makes Chromium preflight it.
        const answer = await page.evaluate(
            async url =>
                fetch(`${url}/v1/chat/completions`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json", Authorization: "Bearer token"},
                    body: JSON.stringify({messages: []})
                }).then(response => response.json()),
            server.url
        );

        expect(answer).toEqual({choices: [{message: {content: "Hello"}}]});
        expect(server.requests).toEqual(["OPTIONS /v1/chat/completions", "POST /v1/chat/completions"]);
    });

    it("lets the renderer reach a provider that grants another origin", async () => {
        launched = await launchApp({packaged: true});
        const {page} = launched;

        const answer = await page.evaluate(
            url => fetch(`${url}/v1/models`).then(response => response.json()),
            server.url
        );

        expect(answer).toEqual({data: [{id: "local-model"}]});
    });
});
