import {defineConfig} from "oxfmt";

export default defineConfig({
    printWidth: 120,
    tabWidth: 4,
    singleQuote: false,
    trailingComma: "none",
    bracketSpacing: false,
    endOfLine: "crlf",
    arrowParens: "avoid",
    sortPackageJson: false,
    sortImports: {
        groups: ["builtin", "external", "internal", "parent", "sibling", "index", "style"],
        ignoreCase: false,
        sortSideEffects: true
    }
});
