import {defineConfig} from "oxlint";

export default defineConfig({
    env: {browser: true, es2024: true},
    settings: {react: {version: "19.2.0"}},
    plugins: ["typescript", "import", "unicorn", "oxc", "react", "vitest"],
    ignorePatterns: ["src/ui/icons/Icons.tsx"],
    options: {
        typeAware: true,
        respectEslintDisableDirectives: false,
        reportUnusedDisableDirectives: "warn"
    },
    categories: {
        correctness: "warn"
    },
    overrides: [
        {
            // Main, the build scripts and the generators run in Node without the app's logging, so they print.
            files: ["src/main.ts", "src/electron/**", "src/**/generate*.ts", "test/e2e/**"],
            rules: {
                "no-console": "off"
            }
        }
    ],
    rules: {
        // Type-aware rules that fight the escape hatches rather than catch bugs.
        "typescript/no-explicit-any": "off",
        "typescript/no-misused-promises": "off",
        "typescript/no-unsafe-argument": "off",
        "typescript/no-unsafe-assignment": "off",
        "typescript/no-unsafe-call": "off",
        "typescript/no-unsafe-member-access": "off",
        "typescript/no-unsafe-return": "off",
        "typescript/no-unsafe-enum-comparison": "off",
        "import/no-named-as-default": "off",
        "import/no-named-as-default-member": "off",
        // The automatic JSX runtime needs no React in scope.
        "react/react-in-jsx-scope": "off",
        // Functions typed to return a promise are async whether or not they await, and effects return a cleanup on some
        // paths and nothing on others, so these two only produce noise here.
        "typescript/require-await": "off",
        "typescript/consistent-return": "off",

        // Base
        "no-console": "warn",
        "array-callback-return": "warn",
        "dot-notation": "warn",
        eqeqeq: "warn",
        curly: "warn",
        "no-else-return": "warn",
        "no-nested-ternary": "warn",
        "no-throw-literal": "warn",
        "no-self-compare": "warn",
        "no-useless-concat": "warn",
        "no-useless-rename": "warn",
        "no-var": "warn",
        "func-style": ["warn", "expression"],
        "object-shorthand": ["warn", "methods"],
        "prefer-arrow-callback": "warn",
        "prefer-promise-reject-errors": "warn",
        "preserve-caught-error": "warn",
        radix: "warn",

        // React
        "react/rules-of-hooks": "warn",
        "react/exhaustive-deps": "warn",
        "react/self-closing-comp": "warn",
        "react/jsx-boolean-value": "warn",
        "react/jsx-curly-brace-presence": ["warn", {props: "never", children: "never", propElementValues: "ignore"}],
        "react/jsx-filename-extension": ["warn", {extensions: [".tsx"]}],
        "react/jsx-no-useless-fragment": ["warn", {allowExpressions: true}],
        "react/jsx-pascal-case": "warn",

        // Import
        "import/first": "warn",
        "import/no-duplicates": "warn",
        "import/newline-after-import": "warn",
        "import/no-cycle": "warn",

        // Vitest
        "vitest/require-mock-type-parameters": "off",
        "vitest/no-focused-tests": "warn",
        "vitest/no-test-prefixes": "warn",
        "vitest/no-alias-methods": "warn",
        "vitest/valid-expect": ["warn", {maxArgs: 2}],

        // Typescript
        "typescript/no-unused-vars": ["warn", {args: "after-used", ignoreRestSiblings: true, caughtErrors: "none"}],
        "typescript/no-shadow": "warn",
        "typescript/no-floating-promises": "warn",
        "typescript/switch-exhaustiveness-check": ["warn", {considerDefaultExhaustiveForUnions: true}],
        "typescript/prefer-includes": "warn",
        "typescript/prefer-string-starts-ends-with": "warn",
        "typescript/prefer-for-of": "warn",
        "typescript/prefer-optional-chain": "warn",
        "typescript/no-unnecessary-boolean-literal-compare": "warn",
        "typescript/no-unnecessary-condition": "warn",
        "typescript/no-unnecessary-type-assertion": "warn",
        "typescript/non-nullable-type-assertion-style": "warn",
        "typescript/prefer-nullish-coalescing": ["error", {ignoreIfStatements: true}],
        "typescript/consistent-type-imports": ["warn", {prefer: "type-imports", fixStyle: "inline-type-imports"}],
        "typescript/consistent-type-definitions": ["warn", "type"],
        "typescript/no-import-type-side-effects": "warn",
        "typescript/prefer-function-type": "warn",
        "typescript/consistent-indexed-object-style": "warn",
        "typescript/no-confusing-non-null-assertion": "warn",

        // Unicorn
        "unicorn/prefer-node-protocol": "warn"
    }
});
