import fs from "node:fs";
import path from "node:path";
import {finished} from "node:stream/promises";

import {flipFuses, FuseV1Options, FuseVersion} from "@electron/fuses";
import {packager} from "@electron/packager";
import {ZipArchive} from "archiver";

// Wraps the build in target/electron with Electron's binary in target/package and zips that to target/dist, so the app can
// be extracted and run standalone. The zip has one top-level folder with the exe, the app in resources/app.asar and the
// theme schema and example theme in themes/.
const root = path.join(import.meta.dirname, "../..");
const buildDir = path.join(root, "target/electron");
const packageDir = path.join(root, "target/package");
// Only the finished zip goes here, apart from packager's unzipped copy of it.
const distDir = path.join(root, "target/dist");
const rootPackage = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as {
    name: string;
    version: string;
    devDependencies: {electron: string};
};

// Packager takes the app's name, version and entry point from a package.json in the folder it packages.
fs.writeFileSync(
    path.join(buildDir, "package.json"),
    JSON.stringify(
        {name: rootPackage.name, version: rootPackage.version, main: "main.mjs", type: "module", private: true},
        null,
        4
    )
);

const [appDir] = await packager({
    dir: buildDir,
    out: packageDir,
    electronVersion: rootPackage.devDependencies.electron,
    prune: false,
    asar: true,
    overwrite: true,
    quiet: true
});
if (!appDir) {
    throw new Error("Packager produced nothing");
}

// See https://www.electronjs.org/docs/latest/tutorial/fuses
const exe =
    process.platform === "darwin"
        ? path.join(appDir, `${rootPackage.name}.app/Contents/MacOS/${rootPackage.name}`)
        : path.join(appDir, process.platform === "win32" ? `${rootPackage.name}.exe` : rootPackage.name);
await flipFuses(exe, {
    version: FuseVersion.V1,
    strictlyRequireAllFuses: true,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    // Still allowed so --inspect works.
    [FuseV1Options.EnableNodeCliInspectArguments]: true,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot]: false,
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
    [FuseV1Options.WasmTrapHandlers]: true
});

fs.copyFileSync(path.join(root, "target/THIRD-PARTY-NOTICES.txt"), path.join(appDir, "THIRD-PARTY-NOTICES.txt"));

const themesDir = path.join(appDir, "themes");
fs.mkdirSync(themesDir);
for (const file of fs.readdirSync(path.join(root, "docs/themes"))) {
    fs.copyFileSync(path.join(root, "docs/themes", file), path.join(themesDir, file));
}

// Packager names the folder after the name, platform and arch it defaulted to, which are the current ones.
const zipName = `${rootPackage.name}-${rootPackage.version}-${process.platform}-${process.arch}.zip`;
fs.mkdirSync(distDir, {recursive: true});
const zipFile = path.join(distDir, zipName);
const output = fs.createWriteStream(zipFile);
const zip = new ZipArchive({zlib: {level: 9}});
zip.pipe(output);
zip.directory(appDir, rootPackage.name);
await zip.finalize();
await finished(output);
console.log(`Wrote ${zipFile}`);
