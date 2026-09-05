import {
    configureSync,
    getAnsiColorFormatter,
    getConsoleSink,
    getLogger as getLogTapeLogger,
    type Logger
} from "@logtape/logtape";

const isProduction = process.env.NODE_ENV === "production";

const ROOT_CATEGORY = "app";

/** Logger under the app's root category, e.g. `getLogger("db")`. Logs go nowhere until {@link configureLogging} is called. */
export const getLogger = (...category: string[]): Logger => getLogTapeLogger([ROOT_CATEGORY, ...category]);

export const configureLogging = () => {
    configureSync({
        // A hot reload of the entry runs this again, which throws unless reset: true.
        reset: true,
        sinks: {
            console: getConsoleSink({
                formatter: getAnsiColorFormatter({
                    timestamp: "date-time",
                    timeZone: null,
                    level: level => level.toUpperCase().padEnd(7),
                    category: ".",
                    format: ({level, timestamp, category, message}) => `${level} [${timestamp}] ${category}: ${message}`
                })
            })
        },
        loggers: [
            {category: ROOT_CATEGORY, sinks: ["console"], lowestLevel: isProduction ? "warning" : "debug"},
            {category: [ROOT_CATEGORY, "sql"], lowestLevel: null},
            {category: ["logtape", "meta"], sinks: ["console"], lowestLevel: "warning"}
        ]
    });
};
