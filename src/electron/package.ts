import fs from "node:fs";
import path from "node:path";
import {finished} from "node:stream/promises";

import {packager} from "@electron/packager";
import {ZipArchive} from "archiver";

// Wraps the build in target/electron with Electron's binary in target/package and zips that to target/dist, so the app can
// be extracted and run standalone. Run with npm run package, which builds first. The zip has one top-level folder with the exe, the app in resources/app,
// and the theme schema and example theme in themes/. The database goes into a data/ folder next to the exe, see main.ts.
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
    JSON.stringify({name: rootPackage.name, version: rootPackage.version, main: "main.mjs", private: true}, null, 4)
);

const [appDir] = await packager({
    dir: buildDir,
    out: packageDir,
    electronVersion: rootPackage.devDependencies.electron,
    // The build has no node_modules, so nothing needs pruning either.
    prune: false,
    // main.ts serves the renderer from plain files, which stays simple to reason about without an archive in between.
    asar: false,
    overwrite: true,
    quiet: true
});
if (!appDir) {
    throw new Error("Packager produced nothing");
}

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
// Under a folder, so extracting into Downloads does not spray files everywhere.
zip.directory(appDir, rootPackage.name);
await zip.finalize();
await finished(output);
console.log(`Wrote ${zipFile}`);
