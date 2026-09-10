import {
    configureSync,
    getConsoleSink,
    getLogger as getLogTapeLogger,
    getTextFormatter,
    type Logger
} from "@logtape/logtape";

const isProduction = process.env.NODE_ENV === "production";

const ROOT_CATEGORY = "app";

/** Logger under the app's root category, e.g. `getLogger("db")`. Logs go nowhere until {@link configureLogging} is called. */
export const getLogger = (...category: string[]): Logger => getLogTapeLogger([ROOT_CATEGORY, ...category]);

export const configureLogging = () => {
    configureSync({
        // A hot reload of the entry runs this again, which errors unless reset: true.
        reset: true,
        sinks: {
            // The console is the only sink: Electron sends the renderer's console output to main, which writes it to the
            // terminal and the log file with a timestamp, level and process in front, see writeLog in main.ts. So the line
            // itself carries only the category, and no colors, which would end up in the file as escapes.
            console: getConsoleSink({
                formatter: getTextFormatter({
                    category: ".",
                    // Logtape's own rendering in the renderer is JSON.stringify, which escapes multi-line strings and
                    // turns errors into {}.
                    value: (value, inspect) => {
                        if (typeof value === "string") {
                            return value;
                        }
                        if (value instanceof Error) {
                            return value.stack ?? `${value.name}: ${value.message}`;
                        }
                        return inspect(value);
                    },
                    format: ({category, message}) => `${category}: ${message}`
                })
            })
        },
        loggers: [
            // Debug and below is for user data like message text, which production must not log. To see trace or debug
            // logging, either override the root level or add an entry with e.g. {category: [ROOT_CATEGORY, "sql"], lowestLevel: "trace"}
            {category: ROOT_CATEGORY, sinks: ["console"], lowestLevel: isProduction ? "info" : "debug"},
            {category: ["logtape", "meta"], sinks: ["console"], lowestLevel: "warning"}
        ]
    });
};
