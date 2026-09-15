import {spawnSync} from "node:child_process";
import fs from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";

import {expect, test} from "vitest";

import mainConfig from "../../src/electron/vite.main.config.ts";
import rendererConfig from "../../src/electron/vite.renderer.config.ts";

// Electron embeds Node and Chromium, and everything else that pins a runtime version must follow those.
// The Node that scripts run on, so node:sqlite and other modules behave the same in and out of the app, and the Vite syntax target for each process.
const electronPath = createRequire(import.meta.url)("electron") as string;
const versions = JSON.parse(
    spawnSync(electronPath, ["-p", "JSON.stringify(process.versions)"], {
        env: {...process.env, ELECTRON_RUN_AS_NODE: "1"},
        encoding: "utf8"
    }).stdout
) as {node: string; chrome: string; electron: string};
const major = (version: string): string => version.split(".")[0]!;

const rootPackage = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../../package.json"), "utf8")) as {
    engines: {node: string};
    devEngines: {runtime: {version: string}};
    volta: {node: string};
    devDependencies: {electron: string};
};

test("the Electron binary is the one package.json asks for", () => {
    expect(versions.electron).toBe(rootPackage.devDependencies.electron);
});

test("package.json pins the Node that Electron embeds", () => {
    expect(rootPackage.volta.node).toBe(versions.node);
    expect(rootPackage.engines.node).toBe(`>= ${versions.node}`);
    expect(rootPackage.devEngines.runtime.version).toBe(`>= ${versions.node}`);
});

test("the main build targets Electron's Node", () => {
    expect(mainConfig.build?.target).toBe(`node${major(versions.node)}`);
});

test("the renderer build targets Electron's Chromium", () => {
    expect(rendererConfig.build?.target).toBe(`chrome${major(versions.chrome)}`);
});
