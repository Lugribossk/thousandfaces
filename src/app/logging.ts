import {
    configureSync,
    getConsoleSink,
    getLogger as getLogTapeLogger,
    getTextFormatter,
    type Logger
} from "@logtape/logtape";

import type {LogLevelSetting} from "../electron/api.ts";

const isProduction = process.env.NODE_ENV === "production";

const ROOT_CATEGORY = "app";

/** Logger under the app's root category, e.g. `getLogger("db")`. Logs go nowhere until {@link configureLogging} is called. */
export const getLogger = (...category: string[]): Logger => getLogTapeLogger([ROOT_CATEGORY, ...category]);

/** Applies the setting both here and to what main writes to the log file, see mainLogging.ts. */
export const applyLogLevel = (level: LogLevelSetting) => {
    configureLogging(level);
    window.logFile.setLevel(level);
};

export const configureLogging = (level: LogLevelSetting = isProduction ? "info" : "debug") => {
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
            {category: ROOT_CATEGORY, sinks: ["console"], lowestLevel: level === "off" ? null : level},
            // Logtape's own warnings stay on even at "off": they report problems of the logging itself, not the app.
            {category: ["logtape", "meta"], sinks: ["console"], lowestLevel: "warning"}
        ]
    });
};
