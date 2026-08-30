import {defineConfig} from "oxlint";

export default defineConfig({
    plugins: ["typescript", "import", "unicorn", "oxc"],
    options: {
        typeAware: true,
        respectEslintDisableDirectives: false,
        reportUnusedDisableDirectives: "warn"
    },
    categories: {
        correctness: "warn"
    },
    rules: {
        "no-unused-vars": "off",
        "typescript/no-explicit-any": "off",
        "typescript/consistent-type-imports": [
            "warn",
            {
                prefer: "type-imports",
                fixStyle: "inline-type-imports"
            }
        ],
        "typescript/consistent-type-definitions": ["warn", "type"],
        "typescript/prefer-nullish-coalescing": [
            "error",
            {
                ignoreIfStatements: true
            }
        ],
        "typescript/no-floating-promises": "off",
        "typescript/no-misused-promises": "off",
        "typescript/no-unsafe-argument": "off",
        "typescript/no-unsafe-assignment": "off",
        "typescript/no-unsafe-call": "off",
        "typescript/no-unsafe-member-access": "off",
        "typescript/no-unsafe-return": "off",
        "typescript/no-unsafe-enum-comparison": "off",
        "import/no-named-as-default": "off",
        "import/no-named-as-default-member": "off"
    }
});
