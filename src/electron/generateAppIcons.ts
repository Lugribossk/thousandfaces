import fs from "node:fs";
import path from "node:path";

import {app, BrowserWindow} from "electron";

// Renders assets/icon.svg into the PNG, ICO and ICNS that the app and its packaging use. Chromium does the rasterizing,
// so this file runs as an Electron main process via npm run generate:app-icon.

const root = path.join(import.meta.dirname, "../..");
const assetsDir = path.join(root, "assets", "icon");
const renderDir = path.join(root, "target/app-icon");
const svg = fs.readFileSync(path.join(assetsDir, "icon.svg"), "utf8");
const sizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024];

/** Rasterizes the icon at one size, keeping the transparent corners outside the rounded plate. */
const render = async (size: number): Promise<Buffer> => {
    const sized = svg.replace('width="1024"', `width="${size}"`).replace('height="1024"', `height="${size}"`);
    const file = path.join(renderDir, `icon-${size}.svg`);
    fs.writeFileSync(file, sized);
    const win = new BrowserWindow({
        width: size,
        height: size,
        useContentSize: true,
        show: false,
        frame: false,
        transparent: true,
        backgroundColor: "#00000000",
        webPreferences: {offscreen: true}
    });
    const painted = Promise.race([
        new Promise<void>(resolve => win.webContents.once("paint", () => resolve())),
        // The event should always come, but a missing frame must not hang the script.
        new Promise<void>(resolve => setTimeout(resolve, 2000))
    ]);
    try {
        await win.loadFile(file);
        await painted;
        const image = await win.webContents.capturePage({x: 0, y: 0, width: size, height: size});
        // On a scaled display the capture comes back larger, so the exact size is pinned here.
        const exact =
            image.getSize().width === size ? image : image.resize({width: size, height: size, quality: "best"});
        return exact.toPNG();
    } finally {
        win.destroy();
    }
};

/** Loading the temporary file occasionally fails with ERR_FAILED, and a retry always succeeded so far. */
const renderWithRetry = async (size: number): Promise<Buffer> => {
    for (let attempt = 1; ; attempt++) {
        try {
            return await render(size);
        } catch (error) {
            if (attempt === 3) {
                throw error;
            }
            await new Promise(resolve => setTimeout(resolve, 250));
        }
    }
};

/** The ICO container: one directory entry per image, each holding PNG data, as Windows accepts since Vista. */
const toIco = (images: {size: number; png: Buffer}[]): Buffer => {
    const header = Buffer.alloc(6);
    header.writeUInt16LE(0, 0);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(images.length, 4);
    const entries = Buffer.alloc(16 * images.length);
    let offset = header.length + entries.length;
    images.forEach(({size, png}, index) => {
        const at = index * 16;
        const dimension = size === 256 ? 0 : size;
        entries.writeUInt8(dimension, at);
        entries.writeUInt8(dimension, at + 1);
        entries.writeUInt16LE(1, at + 4);
        entries.writeUInt16LE(32, at + 6);
        entries.writeUInt32LE(png.length, at + 8);
        entries.writeUInt32LE(offset, at + 12);
        offset += png.length;
    });
    return Buffer.concat([header, entries, ...images.map(({png}) => png)]);
};

/** The ICNS container: a list of chunks named by image type, each holding a PNG. */
const toIcns = (images: {size: number; png: Buffer}[]): Buffer => {
    const typeBySize: Record<number, string> = {
        16: "icp4",
        32: "icp5",
        64: "icp6",
        128: "ic07",
        256: "ic08",
        512: "ic09",
        1024: "ic10"
    };
    const chunks = images.flatMap(({size, png}) => {
        const type = typeBySize[size];
        if (!type) {
            return [];
        }
        const header = Buffer.alloc(8);
        header.write(type, 0, "ascii");
        header.writeUInt32BE(png.length + 8, 4);
        return [Buffer.concat([header, png])];
    });
    const header = Buffer.alloc(8);
    header.write("icns", 0, "ascii");
    header.writeUInt32BE(8 + chunks.reduce((total, chunk) => total + chunk.length, 0), 4);
    return Buffer.concat([header, ...chunks]);
};

const main = async () => {
    await app.whenReady();
    // Without this Electron quits after the first window is destroyed, in the middle of the loop below.
    app.on("window-all-closed", () => undefined);
    fs.mkdirSync(renderDir, {recursive: true});
    const images: {size: number; png: Buffer}[] = [];
    for (const size of sizes) {
        const png = await renderWithRetry(size);
        console.log(`Rendered ${size} pixels`);
        images.push({size, png});
    }
    const iconPng = images.find(({size}) => size === 512)?.png;
    if (!iconPng) {
        throw new Error("The 512 pixel render is missing");
    }
    fs.writeFileSync(path.join(assetsDir, "icon.png"), iconPng);
    fs.writeFileSync(path.join(assetsDir, "icon.ico"), toIco(images.filter(({size}) => size <= 256)));
    fs.writeFileSync(path.join(assetsDir, "icon.icns"), toIcns(images));
    fs.rmSync(renderDir, {recursive: true, force: true});
    console.log(`Wrote icon.png, icon.ico and icon.icns in ${assetsDir}`);
    app.quit();
};

// Awaited at the top level, this never resolves: Electron does not fire ready until the main module has finished.
void main();
