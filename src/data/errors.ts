/** The message of whatever was thrown, for showing to the user. */
export const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));
