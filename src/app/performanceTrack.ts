/**
 * The app's own tracks in the devtools performance view, through Chromium's performance extensibility API.
 * An entry shows up on a named track below the main thread's flame chart, lined up with the render or handler it happened in.
 */

/** The palette devtools offers. The names resolve against Chromium's own theme rather than to fixed colors. */
type TrackColor =
    | "primary"
    | "primary-light"
    | "primary-dark"
    | "secondary"
    | "secondary-light"
    | "secondary-dark"
    | "tertiary"
    | "tertiary-light"
    | "tertiary-dark"
    | "warning"
    | "error";

export type TrackEntryOptions = {
    color?: TrackColor;
    /** Shown in the summary when the entry is selected. Never user data, the same rule as the logs. */
    properties?: [string, string][];
};

export const trackEntry = (
    track: string,
    name: string,
    startMs: number,
    endMs: number,
    {color, properties}: TrackEntryOptions = {}
): void => {
    // Performance.measure adds a "performance timeline measure", while detail.devtools makes it also add the devtools track
    // entry. The measure itself is dropped again right away to prevent them from accumulating forever, but that does not
    // affect the devtools track.
    performance.measure(name, {
        start: startMs,
        end: endMs,
        detail: {
            devtools: {
                dataType: "track-entry",
                track,
                color,
                properties
            }
        }
    });
    performance.clearMeasures(name);
};
