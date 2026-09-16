import type en from "../locales/en.json";

// Types translation keys after the English file, so a misspelled key fails to compile. Merging into i18next's own
// declaration only works for an interface.
declare module "i18next" {
    // oxlint-disable-next-line typescript/consistent-type-definitions
    interface CustomTypeOptions {
        resources: {translation: typeof en};
        strictKeyChecks: true;
    }
}
