import fs from "node:fs";
import path from "node:path";

import {format} from "oxfmt";

import oxfmtConfig from "../../../oxfmt.config.ts";

// Creates icon components in Icons.tsx from the Lucide svg files, with the content of each svg as JSX. The /*#__PURE__*/
// annotations let the bundler exclude every icon the app does not import.

const iconsDir = path.join(import.meta.dirname, "../../../node_modules/lucide-static/icons");
const outFile = path.join(import.meta.dirname, "Icons.tsx");

// Deprecated alias files can collide after capitalization (arrow-down-0-1 and arrow-down-01 are both ArrowDown01),
// so key by component name and only allow collisions with identical content.
const icons = new Map<string, string>();

for (const file of fs.readdirSync(iconsDir).filter(entry => entry.endsWith(".svg"))) {
    const name = path
        .basename(file, ".svg")
        .replace(/^(\w)|(-\w)/g, s => (s.length === 1 ? s : s.slice(1)).toLocaleUpperCase());

    const svg = fs.readFileSync(path.join(iconsDir, file), "utf8");

    if (!svg.includes('viewBox="0 0 24 24"') || !svg.includes('width="24"') || !svg.includes('height="24"')) {
        throw new Error(`Invalid size for ${file}. Icons must be 24x24 with a matching viewBox.`);
    }
    if (svg.includes(' id="') || svg.includes(' style="') || svg.includes("xlink:href")) {
        throw new Error(`Unexpected id/style/xlink attribute on elements for ${file}`);
    }

    // The elements inside the root, whose stroke styling createIcon applies.
    const match = svg.match(/<svg[^>]+>([\s\S]+?)<\/svg>/);
    if (!match) {
        throw new Error(`Unable to extract the content of ${file}`);
    }
    let content = match[1]!;
    // Attributes with dashes become their JSX names.
    content = content.replace(
        /(\w+)-(\w+)=/g,
        (_match, a: string, b: string) => `${a}${b.charAt(0).toUpperCase()}${b.slice(1)}=`
    );
    // Simplify coordinates with many decimals.
    content = content.replace(/\d+\.\d{4,}/g, s => parseFloat(s).toFixed(2));
    content = content.trim();

    const existing = icons.get(name);
    if (existing && existing !== content) {
        throw new Error(`Name collision with different content: ${file} also maps to ${name}Icon`);
    }
    icons.set(name, content);
}

const components = [...icons.entries()].map(
    ([name, content]) =>
        `export const ${name}Icon = /*#__PURE__*/ createIcon(${JSON.stringify(name)}, <>${content}</>);`
);

const source = `// AUTO-GENERATED FILE - DO NOT EDIT! Regenerate with: npm run generate:icons
import {createIcon} from "./createIcon.tsx";

${components.join("\n\n")}
`;

const formatted = await format("Icons.tsx", source, oxfmtConfig);
if (formatted.errors.length > 0) {
    throw new Error(`Error while formatting icon components: ${formatted.errors.map(e => e.message).join(", ")}`);
}
fs.writeFileSync(outFile, formatted.code, "utf8");
console.log(`Generated ${components.length} icons.`);
